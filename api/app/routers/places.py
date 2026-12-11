import uuid
from collections import Counter
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, Query
from geoalchemy2 import Geography, Geometry
from sqlalchemy import Integer, cast, distinct, exists, func, literal, select
from sqlalchemy.dialects.postgresql import JSONB, aggregate_order_by
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_session
from app.models import Mention, Place, PlaceAttribute, Review, ReviewHelpful, SocialLink
from app.schemas import Category, MentionOut, PlaceOut, SearchResult
from app.services.mentions import RECENT, recent_sources
from app.services.opening_hours import week_minute

router = APIRouter(prefix="/places", tags=["places"])

MIN_RADIUS_M, MAX_RADIUS_M, DEFAULT_RADIUS_M = 200, 10_000, 2_000
# Loại chỗ người ta chấm sao.
RATED = ("restaurant", "cafe", "photobooth")
BY_NAME = 20
MAX_RESULTS = 200


def _open_at(minute: int):
    return Place.open_minutes.bool_op("@>")(literal(minute, Integer))


def _tags():
    return (
        select(func.array_agg(distinct(PlaceAttribute.key)))
        .where(PlaceAttribute.place_id == Place.id, PlaceAttribute.value == "true")
        .scalar_subquery()
    )


def _posted():
    return func.coalesce(SocialLink.posted_at, SocialLink.created_at)


def _mentions():
    item = func.jsonb_build_object(
        "platform",
        SocialLink.platform,
        "url",
        SocialLink.url,
        "author",
        SocialLink.author,
        "purposes",
        Mention.purposes,
        "posted_at",
        _posted(),
    )
    return (
        select(func.jsonb_agg(aggregate_order_by(item, _posted().desc()), type_=JSONB))
        .select_from(Mention)
        .join(SocialLink, SocialLink.id == Mention.link_id)
        .where(Mention.place_id == Place.id, SocialLink.status == "approved")
        .correlate(Place)
        .scalar_subquery()
    )


def _approved(*what):
    return (
        select(*what)
        .where(Review.place_id == Place.id, Review.status == "approved")
        .correlate(Place)
    )


def helpful_count():
    """Số người thấy một đánh giá hữu ích, dùng trong câu chọn từ bảng reviews."""
    return (
        select(func.count())
        .select_from(ReviewHelpful)
        .where(ReviewHelpful.review_id == Review.id)
        .correlate(Review)
        .scalar_subquery()
    )


def _cover():
    """Ảnh đầu của đánh giá được thấy hữu ích nhất, rồi tới đánh giá gửi tại quán, mới nhất."""
    return (
        _approved(Review.photos[1])
        .where(func.cardinality(Review.photos) > 0)
        .order_by(helpful_count().desc(), Review.verified.desc(), Review.created_at.desc())
        .limit(1)
        .scalar_subquery()
    )


def columns(minute: int, leave: int | None = None):
    point = cast(Place.geom, Geometry)
    return (
        Place,
        func.ST_Y(point).label("lat"),
        func.ST_X(point).label("lng"),
        _open_at(minute).label("is_open"),
        _open_at(minute if leave is None else leave).label("stays"),
        _tags().label("tags"),
        _mentions().label("mentions"),
        _approved(func.avg(Review.rating)).scalar_subquery().label("rating"),
        _approved(func.count()).scalar_subquery().label("review_count"),
        _approved(func.jsonb_agg(func.to_jsonb(Review.tags), type_=JSONB))
        .scalar_subquery()
        .label("review_tags"),
        _cover().label("cover"),
    )


def to_out(row, distance: float | None = None) -> PlaceOut:
    place: Place = row.Place
    mentions = [MentionOut.model_validate(m) for m in row.mentions or []]
    return PlaceOut(
        rating=None if row.rating is None else round(float(row.rating), 1),
        review_count=row.review_count,
        review_tags=Counter(tag for tags in row.review_tags or [] for tag in tags),
        cover=row.cover,
        mentions=mentions,
        recent_sources=recent_sources(mentions),
        id=place.id,
        name=place.name,
        category=place.category,
        sub_tags=place.sub_tags,
        tags=sorted(row.tags or []),
        lat=row.lat,
        lng=row.lng,
        address=place.address,
        ward=place.ward,
        distance_m=None if distance is None else round(distance),
        is_open=row.is_open,
        opening_hours=(place.opening_hours or {}).get("raw"),
        trust_score=place.trust_score,
        source=place.source,
        origin=place.origin,
        source_date=place.source_date,
        source_count=place.source_count,
        data_updated_at=place.data_updated_at,
        verified_at=place.verified_at,
        verify_source=place.verify_source,
    )


def _like(value: str) -> str:
    escaped = value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"


def name_matches(q: str):
    """Tìm tên không phân biệt dấu."""
    return func.unaccent(Place.name).ilike(func.unaccent(_like(q.strip())), escape="\\")


@router.get("/search", response_model=SearchResult)
@router.get("/nearby", response_model=SearchResult)
async def search(
    lat: float = Query(ge=-90, le=90),
    lng: float = Query(ge=-180, le=180),
    radius_m: int = Query(DEFAULT_RADIUS_M, ge=MIN_RADIUS_M, le=MAX_RADIUS_M),
    category: list[Category] | None = Query(None),
    open_now: bool = False,
    tags: list[str] | None = Query(None, max_length=20),
    q: str | None = Query(None, max_length=100),
    limit: int = Query(MAX_RESULTS, ge=1, le=MAX_RESULTS),
    session: AsyncSession = Depends(get_session),
):
    origin = cast(func.ST_SetSRID(func.ST_MakePoint(lng, lat), 4326), Geography)
    distance = func.ST_Distance(Place.geom, origin)
    minute = week_minute()

    where = [Place.status == "open", func.ST_DWithin(Place.geom, origin, radius_m)]
    if category:
        where.append(Place.category.in_([c.value for c in category]))
    for tag in tags or []:
        where.append(
            exists().where(
                PlaceAttribute.place_id == Place.id,
                PlaceAttribute.key == tag,
                PlaceAttribute.value == "true",
            )
        )
    if q and q.strip():
        where.append(name_matches(q))

    unknown_hours = 0
    if open_now:
        unknown_hours = await session.scalar(
            select(func.count()).select_from(Place).where(*where, Place.open_minutes.is_(None))
        )
        where.append(_open_at(minute))

    total = await session.scalar(select(func.count()).select_from(Place).where(*where))
    rows = await session.execute(
        select(*columns(minute), distance.label("distance"))
        .where(*where)
        .order_by(distance, Place.id)
        .limit(limit)
    )
    return SearchResult(
        places=[to_out(row, row.distance) for row in rows],
        total=total,
        unknown_hours=unknown_hours,
    )


@router.get("/by-name", response_model=list[PlaceOut])
async def by_name(
    q: str = Query(min_length=2, max_length=80),
    session: AsyncSession = Depends(get_session),
):
    """Quán ăn, cafe, photobooth theo tên ở cả thành phố, không cần biết người hỏi đang ở đâu.

    Dùng cho trang chấm quán đã đến: tên bắt đầu đúng chữ gõ đứng trước, rồi tên ngắn hơn.
    """
    wanted = q.strip()
    if len(wanted) < 2:
        return []
    head = _like(wanted)[1:]  # bỏ % ở đầu: chỉ khớp tên bắt đầu bằng chữ gõ
    starts = func.unaccent(Place.name).ilike(func.unaccent(head), escape="\\")
    rows = await session.execute(
        select(*columns(week_minute()), literal(None).label("distance"))
        .where(Place.status == "open", Place.category.in_(RATED), name_matches(wanted))
        .order_by(starts.desc(), func.char_length(Place.name), Place.name, Place.id)
        .limit(BY_NAME)
    )
    return [to_out(row) for row in rows]


@router.get("/branches", response_model=list[PlaceOut])
async def branches(
    q: str = Query(min_length=2, max_length=80),
    lat: float = Query(ge=-90, le=90),
    lng: float = Query(ge=-180, le=180),
    limit: int = Query(15, ge=1, le=40),
    session: AsyncSession = Depends(get_session),
):
    """Mọi cơ sở có tên khớp, gần trước; không giới hạn bán kính để chỉ đường tới đúng quán."""
    if len(q.strip()) < 2:
        return []
    origin = cast(func.ST_SetSRID(func.ST_MakePoint(lng, lat), 4326), Geography)
    distance = func.ST_Distance(Place.geom, origin)
    rows = await session.execute(
        select(*columns(week_minute()), distance.label("distance"))
        .where(Place.status == "open", name_matches(q))
        .order_by(distance, Place.id)
        .limit(limit)
    )
    return [to_out(row, row.distance) for row in rows]


@router.get("/trending", response_model=list[PlaceOut])
async def trending(
    lat: float = Query(ge=-90, le=90),
    lng: float = Query(ge=-180, le=180),
    radius_m: int = Query(DEFAULT_RADIUS_M, ge=MIN_RADIUS_M, le=MAX_RADIUS_M),
    limit: int = Query(5, ge=1, le=20),
    session: AsyncSession = Depends(get_session),
):
    """Quán trong vùng được nhiều người đăng khác nhau nhắc trong 30 ngày."""
    origin = cast(func.ST_SetSRID(func.ST_MakePoint(lng, lat), 4326), Geography)
    distance = func.ST_Distance(Place.geom, origin)
    mentioned = exists().where(
        Mention.place_id == Place.id,
        Mention.link_id == SocialLink.id,
        SocialLink.status == "approved",
        _posted() >= datetime.now(UTC) - RECENT,
    )
    rows = await session.execute(
        select(*columns(week_minute()), distance.label("distance")).where(
            Place.status == "open", func.ST_DWithin(Place.geom, origin, radius_m), mentioned
        )
    )
    places = [to_out(row, row.distance) for row in rows]
    places.sort(key=lambda p: (-p.recent_sources, p.distance_m, str(p.id)))
    return places[:limit]


@router.get("/{place_id}", response_model=PlaceOut)
async def detail(place_id: uuid.UUID, session: AsyncSession = Depends(get_session)):
    row = (
        await session.execute(select(*columns(week_minute())).where(Place.id == place_id))
    ).first()
    if row is None:
        raise HTTPException(404, "Không tìm thấy địa điểm")
    return to_out(row)
