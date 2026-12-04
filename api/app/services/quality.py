"""Điểm đánh giá theo từng tiêu chí (design.md mục 25). Toán thuần, không gọi LLM.

    w_i   = w_time * w_sim * w_trust
    S_a   = (C * m_a + tổng w_i * r_ia) / (C + tổng w_i)
    Score = tổng k_a * S_a / tổng k_a

r_ia là điểm khía cạnh a trong đánh giá i: lấy điểm đọc được từ chữ viết, không có thì lấy số sao
khi người viết có tick đặc điểm a. Đánh giá không nói gì về a thì không tính cho a.
"""

import math
import re
import uuid
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from datetime import UTC, datetime
from statistics import median

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Place, Review, ReviewCriterion, User
from app.services.ranking import Criterion

HALF_LIFE_DAYS = 180
DEFAULT_MEAN = 3.8  # m khi hệ thống chưa có đánh giá nào
DEFAULT_PRIOR_COUNT = 20  # C khi chưa có đánh giá nào
MIN_PRIOR_COUNT = 5  # trung vị quá nhỏ thì một đánh giá đã đủ kéo điểm
TICKED, UNTICKED = 2.0, 0.5

NEW_ACCOUNT_DAYS = 7
BURST_PER_DAY = 3
COPIED_TEXT_MIN = 20

OVERALL = "Số sao chung"
# Khía cạnh chung, chỉ có điểm khi đọc được từ chữ viết (services/aspects.py).
ASPECTS: dict[str, dict[str, str]] = {
    "restaurant": {
        "a_do_an": "Đồ ăn",
        "a_nuoc_dung": "Nước dùng",
        "a_gia": "Giá",
        "a_khong_gian": "Không gian",
        "a_ve_sinh": "Vệ sinh",
        "a_phuc_vu": "Phục vụ",
    },
    "cafe": {
        "a_do_uong": "Đồ uống",
        "a_gia": "Giá",
        "a_khong_gian": "Không gian",
        "a_ve_sinh": "Vệ sinh",
        "a_phuc_vu": "Phục vụ",
    },
}


@dataclass
class Evidence:
    place: uuid.UUID
    author: str
    network: str
    rating: int
    tags: list[str]
    aspects: dict[str, float]
    written: datetime
    joined: datetime | None
    verified: bool
    body: str | None
    weight_trust: float = field(default=1.0)
    # Mã tiêu chí người viết đã chọn: True là Tốt.
    ticks: dict[str, bool] = field(default_factory=dict)


# Tiêu chí trùng nghĩa với khía cạnh chung (ASPECTS) thì lời tick cũng là điểm khía cạnh đó.
CRITERION_ASPECT = {
    "taste": "a_do_an",
    "drink_quality": "a_do_uong",
    "value": "a_gia",
    "cleanliness": "a_ve_sinh",
    "staff_attitude": "a_phuc_vu",
}
TICK_STARS = {True: 5, False: 1}


def with_ticks(read: dict, ticks: dict[str, bool], tags_of: dict[str, str]) -> dict:
    """Điểm khía cạnh: lời người viết tự tick đè lên điểm đọc ra từ chữ."""
    scores = dict(read)
    for code, liked in ticks.items():
        for key in (tags_of.get(code), CRITERION_ASPECT.get(code)):
            if key:
                scores[key] = TICK_STARS[liked]
    return scores


def time_weight(days: float) -> float:
    return 0.5 ** (max(days, 0.0) / HALF_LIFE_DAYS)


def cosine(a: dict[str, float], b: dict[str, float]) -> float | None:
    """None khi một bên chưa có khẩu vị nào để so."""
    norm = math.hypot(*a.values()) * math.hypot(*b.values()) if a and b else 0.0
    if not norm:
        return None
    return max(0.0, min(1.0, sum(v * b.get(k, 0.0) for k, v in a.items()) / norm))


def age_weight(review: Evidence, now: datetime | None = None) -> float:
    return time_weight(((now or datetime.now(UTC)) - review.written).total_seconds() / 86400)


def similarity_weight(sim: float | None) -> float:
    # Chưa biết thì coi là ở giữa, để trọng số là 1.
    return 0.5 + (0.5 if sim is None else sim)


def plain(text: str | None) -> str:
    return " ".join(re.findall(r"\w+", (text or "").lower()))


def set_trust(reviews: list[Evidence]) -> None:
    """Giảm trọng số tài khoản mới, đánh giá dồn dập, cùng mạng cùng quán, chữ chép lại."""
    per_day = Counter((r.author, r.written.date()) for r in reviews)
    same_net = Counter((r.network, r.place) for r in reviews)
    texts = Counter(plain(r.body) for r in reviews if len(plain(r.body)) >= COPIED_TEXT_MIN)
    for r in reviews:
        weight = 1.0 if r.verified else 0.9
        if r.joined is not None and (r.written - r.joined).days < NEW_ACCOUNT_DAYS:
            weight *= 0.6
        if per_day[(r.author, r.written.date())] > BURST_PER_DAY:
            weight *= 0.5
        weight /= same_net[(r.network, r.place)]
        if texts[plain(r.body)] > 1:
            weight *= 0.3
        r.weight_trust = weight


def stars_for(review: Evidence, keys: tuple[str, ...]) -> float | None:
    """r_ia; keys rỗng là số sao chung."""
    if not keys:
        return float(review.rating)
    read = [review.aspects[k] for k in keys if k in review.aspects]
    if read:
        return sum(read) / len(read)
    return float(review.rating) if set(keys) & set(review.tags) else None


def smoothed(prior_count: float, mean: float, votes: list[tuple[float, float]]) -> float:
    """Trung bình Bayes; votes là (trọng số, điểm)."""
    total = sum(w for w, _ in votes)
    return (prior_count * mean + sum(w * r for w, r in votes)) / (prior_count + total)


@dataclass
class Part:
    label: str
    score: float
    importance: float
    reviews: int


class Board:
    """Chấm các quán cùng loại theo một bộ tiêu chí và một người hỏi."""

    def __init__(
        self,
        category: str,
        reviews: list[Evidence],
        ticked: list[Criterion],
        taste: dict[str, float],
        now: datetime | None = None,
    ):
        self.now = now or datetime.now(UTC)
        set_trust(reviews)
        self.reviews = reviews
        self.by_place: dict[uuid.UUID, list[Evidence]] = defaultdict(list)
        habits: dict[str, Counter] = defaultdict(Counter)
        for r in reviews:
            self.by_place[r.place].append(r)
            habits[r.author].update(r.tags)
        counts = [len(found) for found in self.by_place.values()]
        self.prior_count = max(median(counts), MIN_PRIOR_COUNT) if counts else DEFAULT_PRIOR_COUNT
        self.mean = sum(r.rating for r in reviews) / len(reviews) if reviews else DEFAULT_MEAN
        self.weights = {
            id(r): time_weight((self.now - r.written).total_seconds() / 86400)
            * similarity_weight(cosine(taste, dict(habits[r.author])))
            * r.weight_trust
            for r in reviews
        }
        asked = {key for c in ticked for key in c.keys}
        self.criteria = [(c.label, c.keys, TICKED) for c in ticked]
        self.criteria.append((OVERALL, (), UNTICKED))
        self.criteria += [
            (label, (key,), UNTICKED)
            for key, label in ASPECTS.get(category, {}).items()
            if key not in asked and any(key in r.aspects for r in reviews)
        ]
        self.means = {}
        for label, keys, _ in self.criteria:
            found = [v for r in reviews if (v := stars_for(r, keys)) is not None]
            self.means[label] = sum(found) / len(found) if found else self.mean

    def score(self, place: uuid.UUID) -> tuple[float, list[Part]]:
        """Điểm thang 5 và từng tiêu chí."""
        parts = []
        for label, keys, importance in self.criteria:
            votes = [
                (self.weights[id(r)], value)
                for r in self.by_place.get(place, [])
                if (value := stars_for(r, keys)) is not None
            ]
            value = smoothed(self.prior_count, self.means[label], votes)
            parts.append(Part(label, value, importance, len(votes)))
        total = sum(p.importance for p in parts)
        return sum(p.importance * p.score for p in parts) / total, parts


async def evidence_for(session: AsyncSession, category: str) -> list[Evidence]:
    """Mọi đánh giá đã duyệt của một loại quán: m, C và m_a tính trên toàn hệ thống."""
    rows = await session.execute(
        select(Review, User.created_at)
        .join(Place, Place.id == Review.place_id)
        .outerjoin(User, User.id == Review.user_id)
        .where(Review.status == "approved", Place.category == category)
    )
    linked = await session.execute(
        select(ReviewCriterion.version, ReviewCriterion.code, ReviewCriterion.tag).where(
            ReviewCriterion.category == category, ReviewCriterion.tag.is_not(None)
        )
    )
    tags_of: dict[int, dict[str, str]] = defaultdict(dict)
    for version, code, tag in linked:
        tags_of[version][code] = tag
    return [
        Evidence(
            place=r.place_id,
            author=str(r.user_id or r.author_hash),
            network=r.author_hash,
            rating=r.rating,
            tags=list(r.tags),
            aspects=with_ticks(r.aspects or {}, r.criteria or {}, tags_of[r.criteria_version]),
            ticks=dict(r.criteria or {}),
            written=r.created_at,
            joined=joined,
            verified=r.verified,
            body=r.body,
        )
        for r, joined in rows
    ]
