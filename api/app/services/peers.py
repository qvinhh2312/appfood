"""Người đánh giá tick giống bạn chấm quán ra sao. Chỉ dùng đánh giá đã duyệt."""

import uuid
from collections import defaultdict

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Review
from app.schemas import Peers
from app.tags import label_of

# Ít người hơn thì phần trăm vô nghĩa (1 người là 0% hoặc 100%).
MIN_PEERS = 3
GOOD = 4


def summarize(reviews: list[tuple[int, list[str]]], ticked: set[str]) -> Peers:
    """reviews: (số sao, đặc điểm người đánh giá tick)."""
    similar = [(stars, ticked & set(tags)) for stars, tags in reviews if ticked & set(tags)]
    count = len(similar)
    good = sum(stars >= GOOD for stars, _ in similar)
    shared = sorted({tag for _, tags in similar for tag in tags})
    return Peers(
        count=count,
        good=good,
        percent=round(good * 100 / count) if count >= MIN_PEERS else None,
        tags=[label_of(tag) for tag in shared],
    )


async def peers_for(
    session: AsyncSession, places: list[uuid.UUID], ticked: set[str]
) -> dict[uuid.UUID, Peers]:
    if not places or not ticked:
        return {}
    rows = await session.execute(
        select(Review.place_id, Review.rating, Review.tags).where(
            Review.place_id.in_(places),
            Review.status == "approved",
            Review.tags.overlap(sorted(ticked)),
        )
    )
    found: dict[uuid.UUID, list] = defaultdict(list)
    for place, stars, tags in rows:
        found[place].append((stars, tags))
    return {place: summarize(found.get(place, []), ticked) for place in places}
