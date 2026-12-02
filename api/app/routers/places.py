import uuid

from fastapi import APIRouter, Depends, HTTPException, Query
from geoalchemy2 import Geography, Geometry
from sqlalchemy import Integer, cast, distinct, exists, func, literal, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_session
from app.models import Place, PlaceAttribute
from app.schemas import Category, PlaceOut, SearchResult
from app.services.opening_hours import week_minute

router = APIRouter(prefix="/places", tags=["places"])

MIN_RADIUS_M, MAX_RADIUS_M, DEFAULT_RADIUS_M = 200, 10_000, 2_000
MAX_RESULTS = 200


def _open_at(minute: int):
    return Place.open_minutes.bool_op("@>")(literal(minute, Integer))


def _tags():
    return (
        select(func.array_agg(distinct(PlaceAttribute.key)))
        .where(PlaceAttribute.place_id == Place.id, PlaceAttribute.value == "true")
        .scalar_subquery()
    )


def columns(minute: int):
    point = cast(Place.geom, Geometry)
    return (
        Place,
        func.ST_Y(point).label("lat"),
        func.ST_X(point).label("lng"),
        _open_at(minute).label("is_open"),
        _tags().label("tags"),
    )


def to_out(row, distance: float | None = None) -> PlaceOut:
    place: Place = row.Place
    return PlaceOut(
        id=place.id,
        name=place.name,
        category=place.category,
        sub_tags=place.sub_tags,
        tags=sorted(row.tags or []),
        lat=row.lat,
        lng=row.lng,
        address=place.address,
        distance_m=None if distance is None else round(distance),
        is_open=row.is_open,
        opening_hours=(place.opening_hours or {}).get("raw"),
        trust_score=place.trust_score,
        source=place.source,
        data_updated_at=place.data_updated_at,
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


@router.get("/{place_id}", response_model=PlaceOut)
async def detail(place_id: uuid.UUID, session: AsyncSession = Depends(get_session)):
    row = (
        await session.execute(select(*columns(week_minute())).where(Place.id == place_id))
    ).first()
    if row is None:
        raise HTTPException(404, "Không tìm thấy địa điểm")
    return to_out(row)
