"""Theo dõi gu của nhau (design.md mục 26 và 38).

Chỉ hồ sơ người dùng tự bật công khai mới xem được. Người khác thấy: tên và đánh giá đã duyệt.
Quán thích, không thích, ghi chú, lượt xem và lịch sử hỏi trợ lý không bao giờ hiện.
"""

import logging
import uuid

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from redis.asyncio import Redis
from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_session
from app.models import Follow, Place, Review, User
from app.routers.chat import get_redis
from app.routers.me import _quota
from app.routers.places import columns, to_out
from app.schemas import (
    Activity,
    FollowedPlace,
    PersonCard,
    PersonProfile,
    PersonRef,
)
from app.services import blocks, taste
from app.services.accounts import current_user, optional_user
from app.services.opening_hours import week_minute

router = APIRouter(tags=["social"])
log = logging.getLogger("appfood.social")

FEED = 40
LISTED = 24
FAVOURITES = 4
GOOD = 4


async def _following(session: AsyncSession, user: User | None) -> set[uuid.UUID]:
    if user is None:
        return set()
    return set(
        await session.scalars(select(Follow.followee_id).where(Follow.follower_id == user.id))
    )


async def _activity(session: AsyncSession, where, limit: int) -> list[Activity]:
    """Đánh giá đã duyệt của những người khớp `where`, mới nhất trước."""
    reviews = await session.execute(
        select(Review, User, Place)
        .join(User, User.id == Review.user_id)
        .join(Place, Place.id == Review.place_id)
        .where(Review.status == "approved", where)
        .order_by(Review.created_at.desc())
        .limit(limit)
    )
    return [
        Activity(
            person=PersonRef(id=user.id, name=user.name),
            place_id=place.id,
            place_name=place.name,
            category=place.category,
            rating=review.rating,
            text=review.body,
            photos=list(review.photos),
            at=review.created_at,
        )
        for review, user, place in reviews
    ]


@router.get("/people", response_model=list[PersonCard])
async def discover(
    viewer: User | None = Depends(optional_user), session: AsyncSession = Depends(get_session)
):
    """Hồ sơ công khai: người hợp gu đứng trước, rồi tới ai từng đụng cùng quán với bạn."""
    mine: set[uuid.UUID] = set()
    if viewer:
        mine = set(
            await session.scalars(select(Review.place_id).where(Review.user_id == viewer.id))
        )
    hidden = await blocks.apart(session, viewer)
    alike = await taste.matches(session, viewer.id) if viewer else {}
    people = list(
        await session.scalars(
            select(User)
            .where(User.public, User.id != (viewer.id if viewer else None), User.id.not_in(hidden))
            .order_by(User.id.in_(list(alike)).desc(), User.created_at.desc())
            .limit(200)
        )
    )
    if not people:
        return []
    touched: dict[uuid.UUID, set[uuid.UUID]] = {u.id: set() for u in people}
    reviews: dict[uuid.UUID, int] = dict.fromkeys(touched, 0)
    for user_id, place_id in await session.execute(
        select(Review.user_id, Review.place_id).where(
            Review.status == "approved", Review.user_id.in_(list(touched))
        )
    ):
        touched[user_id].add(place_id)
        reviews[user_id] += 1
    followed = await _following(session, viewer)
    cards = [
        PersonCard(
            id=u.id,
            name=u.name,
            reviews=reviews[u.id],
            shared=len(touched[u.id] & mine),
            following=u.id in followed,
            taste=alike.get(u.id),
        )
        for u in people
    ]

    def order(card: PersonCard):
        good = card.taste.percent if card.taste else 0
        good = good if good >= taste.GOOD_MATCH else 0
        return -good, -card.shared, -card.reviews, card.name

    cards.sort(key=order)
    return cards[:20]


async def _visible(session: AsyncSession, user_id: uuid.UUID, viewer: User | None) -> User:
    user = await session.get(User, user_id)
    hidden = await blocks.apart(session, viewer)
    if user is None or user.id in hidden or not (user.public or (viewer and viewer.id == user.id)):
        raise HTTPException(404, "Hồ sơ này không công khai")
    return user


@router.get("/people/{user_id}", response_model=PersonProfile)
async def person(
    user_id: uuid.UUID,
    viewer: User | None = Depends(optional_user),
    session: AsyncSession = Depends(get_session),
):
    user = await _visible(session, user_id, viewer)
    mine = Review.user_id == user.id, Review.status == "approved"
    ratings = [float(r) for r in await session.scalars(select(Review.rating).where(*mine))]
    histogram = [ratings.count(step / 2) for step in range(1, 11)]
    best = await session.execute(
        select(*columns(week_minute()))
        .join(Review, Review.place_id == Place.id)
        .where(*mine, Review.rating >= GOOD)
        .order_by(Review.rating.desc(), Review.created_at.desc())
        .limit(FAVOURITES)
    )
    followers = await session.scalar(
        select(func.count()).select_from(Follow).where(Follow.followee_id == user.id)
    )
    follows = await session.scalar(
        select(func.count()).select_from(Follow).where(Follow.follower_id == user.id)
    )
    recent = await _activity(session, User.id == user.id, LISTED)
    alike = {}
    if viewer and viewer.id != user.id:
        alike = await taste.matches(session, viewer.id, [user.id])
    return PersonProfile(
        taste=alike.get(user.id),
        id=user.id,
        name=user.name,
        me=bool(viewer and viewer.id == user.id),
        public=user.public,
        following=user.id in await _following(session, viewer),
        followers=followers,
        follows=follows,
        review_count=len(ratings),
        histogram=histogram,
        favourites=[to_out(row) for row in best],
        reviews=recent,
    )


@router.put("/people/{user_id}/follow", status_code=204)
async def follow(
    user_id: uuid.UUID,
    request: Request,
    viewer: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
    redis: Redis = Depends(get_redis),
):
    await _quota(redis, request)
    if user_id == viewer.id:
        raise HTTPException(422, "Đây là bạn mà.")
    await _visible(session, user_id, viewer)
    await session.execute(
        insert(Follow).values(follower_id=viewer.id, followee_id=user_id).on_conflict_do_nothing()
    )
    await session.commit()
    return Response(status_code=204)


@router.delete("/people/{user_id}/follow", status_code=204)
async def unfollow(
    user_id: uuid.UUID,
    viewer: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
):
    await session.execute(
        delete(Follow).where(Follow.follower_id == viewer.id, Follow.followee_id == user_id)
    )
    await session.commit()
    return Response(status_code=204)


def _followed_by(viewer: User):
    """Chỉ người mình theo dõi và vẫn còn để công khai."""
    return (
        User.id.in_(select(Follow.followee_id).where(Follow.follower_id == viewer.id)) & User.public
    )


@router.get("/feed", response_model=list[Activity])
async def feed(viewer: User = Depends(current_user), session: AsyncSession = Depends(get_session)):
    return await _activity(session, _followed_by(viewer), FEED)


@router.get("/feed/places", response_model=list[FollowedPlace])
async def feed_places(
    viewer: User = Depends(current_user), session: AsyncSession = Depends(get_session)
):
    """Quán những người mình theo dõi đã chấm, để đưa lên bản đồ."""
    recent = await _activity(session, _followed_by(viewer), 200)
    latest: dict[uuid.UUID, Activity] = {}
    for item in recent:
        latest.setdefault(item.place_id, item)
    if not latest:
        return []
    rows = await session.execute(
        select(*columns(week_minute())).where(Place.id.in_(list(latest)), Place.status == "open")
    )
    found = [to_out(row) for row in rows]
    found.sort(key=lambda p: latest[p.id].at, reverse=True)
    return [FollowedPlace(place=p, who=latest[p.id].person) for p in found]
