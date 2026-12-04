"""Gợi ý lai theo gu (design.md mục 19): lọc theo nội dung (CBF) và lọc cộng tác (CF).

Người dùng chỉ là một mã ngẫu nhiên do máy họ tạo; ở đây chỉ thấy mã băm của nó. Mọi con số đều
giải thích được: CBF nói đặc điểm nào giống, CF chỉ lên tiếng khi đủ người khác nhau.
"""

import math
import uuid
from collections import defaultdict
from collections.abc import Iterable
from dataclasses import dataclass, field

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Interaction, Place, User
from app.routers.places import columns, to_out
from app.services import identity, ranking
from app.services.opening_hours import week_minute

# Mức thích suy từ hành vi: mở xem là tín hiệu yếu, lưu và chấm sao cao là mạnh.
ACTION_WEIGHT = {"view": 1.0, "directions": 3.0, "save": 5.0}  # save: bấm thích
RATED_WEIGHT = {1: -4.0, 2: -3.0, 3: 0.0, 4: 4.0, 5: 5.0}
HIDDEN = -5.0
# Ít hơn mức này thì "người cũng thích" chỉ là ngẫu nhiên, và dễ đoán ra là ai.
MIN_SHARED = 3
# Chặn một người tạo nhiều mã máy để đẩy quán: người trùng phải đến từ ít nhất ngần này mạng.
MIN_NETWORKS = 2
TOP_FEATURES = 3


def user_hash(device: uuid.UUID) -> str:
    return identity.device_hash(device)


def preference(events: Iterable[tuple[str, int | None]]) -> float:
    """Mức thích một quán của một người. Âm là không hợp."""
    seen = dict(events)
    if "hide" in seen:
        return HIDDEN
    if "rated" in seen:  # đã tự chấm sao thì lời chấm quyết định
        return RATED_WEIGHT.get(seen["rated"] or 0, 0.0)
    if seen.keys() == {"view"}:  # chạm xem một lần chưa nói lên sở thích
        return 0.0
    return max((ACTION_WEIGHT[k] for k in seen if k in ACTION_WEIGHT), default=0.0)


def build_profile(liked: Iterable[tuple[float, dict[str, float]]]) -> dict[str, float]:
    """Cộng đặc điểm các quán theo mức thích; quán bị chê kéo đặc điểm của nó xuống."""
    total: dict[str, float] = defaultdict(float)
    for weight, features in liked:
        for tag, confidence in features.items():
            total[tag] += weight * confidence
    return {tag: value for tag, value in total.items() if value}


def content_score(profile: dict[str, float], features: dict[str, float]) -> tuple[float, list[str]]:
    """Độ giống cosine giữa gu và quán (0 đến 1), kèm các đặc điểm chung mạnh nhất."""
    shared = [t for t in features if profile.get(t, 0) > 0]
    if not shared:
        return 0.0, []
    dot = sum(profile.get(t, 0.0) * v for t, v in features.items())
    length = math.hypot(*profile.values()) * math.hypot(*features.values())
    shared.sort(key=lambda t: (-profile[t] * features[t], t))
    return max(0.0, min(1.0, dot / length)), shared[:TOP_FEATURES]


def community_scores(
    liked: dict[uuid.UUID, float],
    fans: dict[uuid.UUID, dict[str, str]],
    candidates: Iterable[uuid.UUID],
) -> dict[uuid.UUID, float]:
    """Lọc cộng tác theo quán: quán nào hay được chính những người thích quán của bạn thích.

    fans[quán] = {mã người khác thích quán đó: mã mạng của họ}.
    """
    weight = sum(liked.values())
    found = {}
    for candidate in candidates:
        if candidate in liked or candidate not in fans:
            continue
        total = 0.0
        for mine, value in liked.items():
            others = fans.get(mine, {})
            shared = others.keys() & fans[candidate].keys()
            if len(shared) < MIN_SHARED or len({others[u] for u in shared}) < MIN_NETWORKS:
                continue
            total += value * len(shared) / math.sqrt(len(others) * len(fans[candidate]))
        if total:
            found[candidate] = total / weight
    return found


def features_of(row, out) -> dict[str, float]:
    place = row.Place
    tags = ranking.tag_confidence(place.category, place.name, place.sub_tags, list(row.tags or []))
    tags = ranking.add_mentions(place.category, tags, out.mentions)
    return ranking.add_reviews(place.category, tags, out.review_tags)


@dataclass
class Taste:
    me: str
    mine: dict[uuid.UUID, float] = field(default_factory=dict)
    profile: dict[str, float] = field(default_factory=dict)

    @property
    def liked(self) -> dict[uuid.UUID, float]:
        return {place: value for place, value in self.mine.items() if value > 0}

    @property
    def hidden(self) -> set[uuid.UUID]:
        return {place for place, value in self.mine.items() if value <= HIDDEN}

    async def community(
        self, session: AsyncSession, candidates: list[uuid.UUID]
    ) -> dict[uuid.UUID, float]:
        liked = self.liked
        if not liked or not candidates:
            return {}
        rows = await session.scalars(
            select(Interaction).where(
                Interaction.place_id.in_([*liked, *candidates]), Interaction.user_hash != self.me
            )
        )
        events: dict[tuple[uuid.UUID, str], list] = defaultdict(list)
        networks = {}
        for row in rows:
            events[row.place_id, row.user_hash].append((row.kind, row.value))
            networks[row.user_hash] = row.net_hash
        fans: dict[uuid.UUID, dict[str, str]] = defaultdict(dict)
        for (place, user), done in events.items():
            if preference(done) > 0:
                fans[place][user] = networks[user]
        return community_scores(liked, fans, candidates)


async def load(
    session: AsyncSession, device: uuid.UUID | None, personal: bool = True
) -> Taste | None:
    """Gu của một máy; None khi chưa ghi nhớ gì.

    Tắt gợi ý theo gu (khách gửi `personal=False`, tài khoản lưu trong hồ sơ) thì chỉ còn quán đã
    bấm không thích: đó là yêu cầu rõ ràng, không phải đoán gu.
    """
    if device is None:
        return None
    me = user_hash(device)
    prefs = await session.scalar(select(User.prefs).where(User.device_hash == me))
    if prefs and prefs.get("personal") is False:
        personal = False
    events: dict[uuid.UUID, list] = defaultdict(list)
    for row in await session.scalars(select(Interaction).where(Interaction.user_hash == me)):
        events[row.place_id].append((row.kind, row.value))
    mine = {place: preference(done) for place, done in events.items()}
    if not personal:
        mine = {place: value for place, value in mine.items() if value <= HIDDEN}
    if not mine:
        return None
    if not personal:
        return Taste(me=me, mine=mine)
    rows = await session.execute(select(*columns(week_minute())).where(Place.id.in_(mine)))
    profile = build_profile((mine[r.Place.id], features_of(r, to_out(r))) for r in rows)
    return Taste(me=me, mine=mine, profile=profile)
