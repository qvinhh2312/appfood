"""Theo dõi gu của nhau (design.md mục 26).

Chỉ hồ sơ người dùng tự bật công khai mới xem được. Người khác thấy: tên, quán muốn đi, quán đã
đi và đánh giá đã duyệt. Ghi chú, quán "không hợp", lượt xem và lịch sử hỏi trợ lý không bao giờ
hiện.
"""

import logging
import uuid

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from redis.asyncio import Redis
from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_session
from app.models import Follow, Interaction, Place, Review, User
from app.routers.chat import get_redis
from app.routers.me import _quota
from app.routers.places import columns, to_out
from app.schemas import (
    Activity,
    FollowedPlace,
    PersonCard,
    PersonProfile,
    PersonRef,
    PlacePeople,
    Visitor,
)
from app.services import blocks, taste
from app.services.accounts import current_user, optional_user
from app.services.opening_hours import week_minute

router = APIRouter(tags=["social"])
log = logging.getLogger("appfood.social")

SHOWN_PEOPLE = 12
FEED = 40
LISTED = 24
FAVOURITES = 4
GOOD, POOR = 4, 2.5
MARKS = ("save", "been")


async def _following(session: AsyncSession, user: User | None) -> set[uuid.UUID]:
    if user is None:
        return set()
    return set(
        await session.scalars(select(Follow.followee_id).where(Follow.follower_id == user.id))
    )


async def _activity(session: AsyncSession, where, limit: int) -> list[Activity]:
    """Đánh giá đã duyệt, quán muốn đi và đã đi của những người khớp `where`, mới nhất trước."""
    found: list[Activity] = []
    reviews = await session.execute(
        select(Review, User, Place)
        .join(User, User.id == Review.user_id)
        .join(Place, Place.id == Review.place_id)
        .where(Review.status == "approved", where)
        .order_by(Review.created_at.desc())
        .limit(limit)
    )
    for review, user, place in reviews:
        found.append(
            Activity(
                person=PersonRef(id=user.id, name=user.name),
                did="review",
                place_id=place.id,
                place_name=place.name,
                category=place.category,
                rating=review.rating,
                text=review.body,
                photos=list(review.photos),
                at=review.created_at,
            )
        )
    marks = await session.execute(
        select(Interaction, User, Place)
        .join(User, User.device_hash == Interaction.user_hash)
        .join(Place, Place.id == Interaction.place_id)
        .where(Interaction.kind.in_(MARKS), where)
        .order_by(Interaction.updated_at.desc())
        .limit(limit)
    )
    for mark, user, place in marks:
        found.append(
            Activity(
                person=PersonRef(id=user.id, name=user.name),
                did=mark.kind,
                place_id=place.id,
                place_name=place.name,
                category=place.category,
                rating=None,
                text=None,
                photos=[],
                at=mark.updated_at,
            )
        )
    found.sort(key=lambda a: a.at, reverse=True)
    return found[:limit]


@router.get("/places/{place_id}/people", response_model=PlacePeople)
async def around_place(
    place_id: uuid.UUID,
    viewer: User | None = Depends(optional_user),
    session: AsyncSession = Depends(get_session),
):
    """Số đếm gộp của mọi người, và những ai (đã bật công khai) từng lưu, đi hay chấm quán này."""
    # Đếm theo mạng, để một người tạo nhiều mã máy vẫn chỉ là một.
    counts = dict(
        (
            await session.execute(
                select(Interaction.kind, func.count(Interaction.net_hash.distinct()))
                .where(Interaction.place_id == place_id, Interaction.kind.in_(MARKS))
                .group_by(Interaction.kind)
            )
        ).all()
    )
    reviews, average, good, poor = (
        await session.execute(
            select(
                func.count(),
                func.avg(Review.rating),
                func.count().filter(Review.rating >= GOOD),
                func.count().filter(Review.rating <= POOR),
            ).where(Review.place_id == place_id, Review.status == "approved")
        )
    ).one()

    followed = await _following(session, viewer)
    hidden = await blocks.apart(session, viewer)
    people: dict[uuid.UUID, Visitor] = {}
    rated = await session.execute(
        select(User, Review.rating)
        .join(Review, Review.user_id == User.id)
        .where(Review.place_id == place_id, Review.status == "approved", User.public)
    )
    for user, rating in rated:
        people[user.id] = Visitor(
            id=user.id, name=user.name, did="review", rating=rating, followed=user.id in followed
        )
    marked = await session.execute(
        select(User, Interaction.kind)
        .join(Interaction, Interaction.user_hash == User.device_hash)
        .where(Interaction.place_id == place_id, Interaction.kind.in_(MARKS), User.public)
        .order_by(Interaction.kind)  # "been" trước "save"
    )
    for user, kind in marked:
        people.setdefault(
            user.id,
            Visitor(
                id=user.id, name=user.name, did=kind, rating=None, followed=user.id in followed
            ),
        )
    listed = sorted(
        (p for p in people.values() if p.id not in hidden),
        key=lambda p: (not p.followed, p.did != "review", p.name),
    )
    return PlacePeople(
        want=counts.get("save", 0),
        been=counts.get("been", 0),
        reviews=reviews,
        average=None if average is None else round(float(average), 1),
        good=good,
        poor=poor,
        people=listed[:SHOWN_PEOPLE],
    )


@router.get("/people", response_model=list[PersonCard])
async def discover(
    viewer: User | None = Depends(optional_user), session: AsyncSession = Depends(get_session)
):
    """Hồ sơ công khai: người hợp gu đứng trước, rồi tới ai từng đụng cùng quán với bạn."""
    mine: set[uuid.UUID] = set()
    if viewer:
        mine = set(
            await session.scalars(
                select(Interaction.place_id).where(
                    Interaction.user_hash == viewer.device_hash, Interaction.kind.in_(MARKS)
                )
            )
        ) | set(await session.scalars(select(Review.place_id).where(Review.user_id == viewer.id)))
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
    been: dict[uuid.UUID, int] = dict.fromkeys(touched, 0)
    for user_id, place_id in await session.execute(
        select(Review.user_id, Review.place_id).where(
            Review.status == "approved", Review.user_id.in_(list(touched))
        )
    ):
        touched[user_id].add(place_id)
        reviews[user_id] += 1
    for user_id, place_id, kind in await session.execute(
        select(User.id, Interaction.place_id, Interaction.kind)
        .join(Interaction, Interaction.user_hash == User.device_hash)
        .where(User.id.in_(list(touched)), Interaction.kind.in_(MARKS))
    ):
        touched[user_id].add(place_id)
        if kind == "been":
            been[user_id] += 1
    followed = await _following(session, viewer)
    cards = [
        PersonCard(
            id=u.id,
            name=u.name,
            reviews=reviews[u.id],
            been=been[u.id],
            shared=len(touched[u.id] & mine),
            following=u.id in followed,
            taste=alike.get(u.id),
        )
        for u in people
    ]

    def order(card: PersonCard):
        good = card.taste.percent if card.taste else 0
        good = good if good >= taste.GOOD_MATCH else 0
        return -good, -card.shared, -card.reviews, -card.been, card.name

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
    lists = {}
    for kind in MARKS:
        rows = await session.execute(
            select(*columns(week_minute()))
            .join(Interaction, Interaction.place_id == Place.id)
            .where(Interaction.user_hash == user.device_hash, Interaction.kind == kind)
            .order_by(Interaction.updated_at.desc())
            .limit(LISTED)
        )
        lists[kind] = [to_out(row) for row in rows]
    totals = dict(
        (
            await session.execute(
                select(Interaction.kind, func.count())
                .where(Interaction.user_hash == user.device_hash, Interaction.kind.in_(MARKS))
                .group_by(Interaction.kind)
            )
        ).all()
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
        want_count=totals.get("save", 0),
        been_count=totals.get("been", 0),
        review_count=len(ratings),
        histogram=histogram,
        favourites=[to_out(row) for row in best],
        want=lists["save"],
        been=lists["been"],
        reviews=[a for a in recent if a.did == "review"],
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
    """Quán những người mình theo dõi đã lưu, đã đi hoặc đã chấm, để đưa lên bản đồ."""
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
    return [FollowedPlace(place=p, who=latest[p.id].person, did=latest[p.id].did) for p in found]
