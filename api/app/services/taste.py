"""Độ hợp gu: hai người chấm những quán cả hai cùng đánh giá giống nhau tới đâu.

Mỗi quán chung tính độ gần nhau của số sao; tiêu chí cả hai cùng tick thì tính thêm tỷ lệ tick
giống nhau và lấy trung bình với số sao. Dưới MIN_SHARED quán chung thì không đưa con số nào.
Chỉ dùng đánh giá đã duyệt.
"""

import uuid
from collections.abc import Iterable

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Review
from app.schemas import TasteMatch

MIN_SHARED = 3
STARS_SPAN = 4.5  # nửa sao tới 5 sao
GOOD_MATCH = 50  # từ mức này mới được đẩy lên đầu danh sách người

Opinion = tuple[float, dict[str, bool]]  # số sao, tiêu chí đã tick


def agreement(mine: Opinion, theirs: Opinion) -> float:
    stars = 1 - abs(mine[0] - theirs[0]) / STARS_SPAN
    both = mine[1].keys() & theirs[1].keys()
    if not both:
        return stars
    return (stars + sum(mine[1][code] == theirs[1][code] for code in both) / len(both)) / 2


def match(mine: dict[uuid.UUID, Opinion], theirs: dict[uuid.UUID, Opinion]) -> TasteMatch | None:
    shared = mine.keys() & theirs.keys()
    if len(shared) < MIN_SHARED:
        return None
    total = sum(agreement(mine[place], theirs[place]) for place in shared)
    return TasteMatch(percent=round(100 * total / len(shared)), shared=len(shared))


async def _opinions(session: AsyncSession, *where) -> dict[uuid.UUID, dict[uuid.UUID, Opinion]]:
    rows = await session.execute(
        select(Review.user_id, Review.place_id, Review.rating, Review.criteria).where(
            Review.status == "approved", Review.user_id.is_not(None), *where
        )
    )
    found: dict[uuid.UUID, dict[uuid.UUID, Opinion]] = {}
    for user, place, rating, ticks in rows:
        found.setdefault(user, {})[place] = (float(rating), ticks or {})
    return found


async def matches(
    session: AsyncSession, viewer: uuid.UUID, others: Iterable[uuid.UUID] | None = None
) -> dict[uuid.UUID, TasteMatch]:
    """Mức hợp của `viewer` với từng người trong `others`; trống là mọi người có quán chung."""
    mine = (await _opinions(session, Review.user_id == viewer)).get(viewer, {})
    if len(mine) < MIN_SHARED:
        return {}
    where = [Review.place_id.in_(list(mine)), Review.user_id != viewer]
    if others is not None:
        where.append(Review.user_id.in_(list(others)))
    found = {
        user: match(mine, theirs) for user, theirs in (await _opinions(session, *where)).items()
    }
    return {user: result for user, result in found.items() if result}
