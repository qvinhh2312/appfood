"""Nhập và kiểm tra tay dữ liệu quán (mục 11). Bảo vệ bằng một token dùng chung;
thay bằng tài khoản và phân quyền khi có đăng nhập."""

import secrets
import uuid
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from geoalchemy2 import Geography, Geometry
from sqlalchemy import Integer, String, cast, delete, exists, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.areas import AREAS
from app.config import settings
from app.db import get_session
from app.models import Place, PlaceAttribute
from app.routers.places import columns, name_matches, to_out
from app.schemas import (
    AdminList,
    AdminPlace,
    Category,
    DataReport,
    LatLng,
    Metric,
    PlaceCreate,
    PlaceUpdate,
    Progress,
)
from app.services import audit, datacheck, metrics
from app.services.opening_hours import parse_opening_hours, to_multirange, week_minute
from app.tags import allowed_tags

MIN_TOKEN_LENGTH = 16
FOOD = ["restaurant", "cafe"]
NEAR_M, NEAR_LIMIT = 200, 30  # GPS trong ngõ lệch vài chục mét
bearer = HTTPBearer(auto_error=False)


def require_admin(credentials: HTTPAuthorizationCredentials | None = Depends(bearer)):
    if len(settings.admin_token) < MIN_TOKEN_LENGTH:
        raise HTTPException(503, f"Chưa đặt ADMIN_TOKEN (tối thiểu {MIN_TOKEN_LENGTH} ký tự)")
    if credentials is None or not secrets.compare_digest(
        credentials.credentials.encode(), settings.admin_token.encode()
    ):
        raise HTTPException(401, "Token không đúng")


router = APIRouter(prefix="/admin", tags=["admin"], dependencies=[Depends(require_admin)])


def _in_area(area: str):
    south, west, north, east = AREAS[area]
    return func.ST_Intersects(
        cast(Place.geom, Geometry), func.ST_MakeEnvelope(west, south, east, north, 4326)
    )


def _has_manual_tags():
    return exists().where(PlaceAttribute.place_id == Place.id, PlaceAttribute.source == "manual")


def _to_admin(row, distance: float | None = None) -> AdminPlace:
    place = row.Place
    return AdminPlace(
        **to_out(row, distance).model_dump(),
        status=place.status,
        edited_fields=place.edited_fields,
        auto_status=place.auto_status,
        auto_score=place.auto_score,
        auto_checks=place.auto_checks or [],
        auto_checked_at=place.auto_checked_at,
    )


async def _load(session: AsyncSession, place_id: uuid.UUID) -> AdminPlace:
    query = select(*columns(week_minute())).where(Place.id == place_id)
    row = (await session.execute(query.execution_options(populate_existing=True))).one()
    return _to_admin(row)


@router.get("/places", response_model=AdminList)
async def list_places(
    area: str | None = None,
    category: Category | None = None,
    state: Literal["review", "auto_ok", "todo", "no_hours", "verified", "all"] = "review",
    q: str | None = Query(None, max_length=100),
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    session: AsyncSession = Depends(get_session),
):
    # Không chọn loại thì mọi loại: cây xăng, hiệu thuốc sai cũng phải thấy được.
    where = [Place.category == category.value] if category else []
    if area:
        if area not in AREAS:
            raise HTTPException(422, "Khu vực không hợp lệ")
        where.append(_in_area(area))
    unchecked = [Place.verified_at.is_(None), Place.status == "open"]
    if state == "review":  # máy chưa chắc hoặc thấy sai: người xem, theo thứ tự máy xếp
        where += [*unchecked, Place.auto_status.in_(["conflict", "review"])]
    elif (
        state == "auto_ok"
    ):  # máy thấy khớp: để người xem ngẫu nhiên vài quán, đo máy sai bao nhiêu
        where += [*unchecked, Place.auto_status == "ok"]
    elif state == "todo":
        where += unchecked
    elif state == "no_hours":
        where += [Place.open_minutes.is_(None), Place.status == "open"]
    elif state == "verified":
        where.append(Place.verified_at.is_not(None))
    if q and q.strip():
        where.append(name_matches(q))
    total = await session.scalar(select(func.count()).select_from(Place).where(*where))
    # Quán OSM mô tả kỹ hơn thường là quán đáng nhập trước.
    detail = (
        Place.open_minutes.is_not(None).cast(Integer)
        + Place.address.is_not(None).cast(Integer)
        + (func.cardinality(Place.sub_tags) > 0).cast(Integer)
    )
    if state == "verified":
        order = [Place.verified_at.desc()]
    elif state == "review":
        order = [Place.auto_priority.desc().nulls_last()]
    elif state == "auto_ok":
        order = [func.md5(cast(Place.id, String))]  # trộn cố định, lật trang không lặp
    else:
        order = [detail.desc(), Place.name]
    rows = await session.execute(
        select(*columns(week_minute()))
        .where(*where)
        .order_by(*order, Place.id)
        .offset(offset)
        .limit(limit)
    )
    return AdminList(places=[_to_admin(row) for row in rows], total=total)


@router.post("/places/near", response_model=AdminList)
async def near(body: LatLng, session: AsyncSession = Depends(get_session)):
    """Quán ăn và cafe quanh người đang đứng nhập liệu, gần nhất trước, kể cả quán đã đóng.
    Toạ độ đi trong thân yêu cầu, không nằm trên địa chỉ."""
    origin = cast(func.ST_SetSRID(func.ST_MakePoint(body.lng, body.lat), 4326), Geography)
    distance = func.ST_Distance(Place.geom, origin)
    where = [Place.category.in_(FOOD), func.ST_DWithin(Place.geom, origin, NEAR_M)]
    total = await session.scalar(select(func.count()).select_from(Place).where(*where))
    rows = await session.execute(
        select(*columns(week_minute()), distance.label("distance"))
        .where(*where)
        .order_by(distance, Place.id)
        .limit(NEAR_LIMIT)
    )
    return AdminList(places=[_to_admin(row, row.distance) for row in rows], total=total)


@router.get("/metrics", response_model=list[Metric])
async def pilot_metrics(
    days: int = Query(28, ge=1, le=180), session: AsyncSession = Depends(get_session)
):
    """Chỉ tiêu dừng pilot, kèm ngưỡng và cách đếm."""
    return await metrics.pilot(session, days)


@router.get("/data-check", response_model=DataReport)
async def data_check(area: str = "cau-giay", session: AsyncSession = Depends(get_session)):
    """Chỗ nào trong dữ liệu quán cần người xem lại. `area` trống là mọi khu vực."""
    if area and area not in AREAS:
        raise HTTPException(422, "Khu vực không có trong danh sách")
    return await datacheck.report(session, area)


@router.get("/progress", response_model=list[Progress])
async def progress(session: AsyncSession = Depends(get_session)):
    result = []
    for area in AREAS:
        counts = (
            await session.execute(
                select(
                    func.count().label("total"),
                    func.count(Place.verified_at).label("verified"),
                    func.count(Place.open_minutes).label("with_hours"),
                    func.count().filter(_has_manual_tags()).label("with_tags"),
                    func.count()
                    .filter(Place.verified_at.is_(None), Place.auto_status == "ok")
                    .label("auto_ok"),
                    func.count()
                    .filter(Place.verified_at.is_(None), Place.auto_status == "conflict")
                    .label("auto_conflict"),
                ).where(Place.category.in_(FOOD), Place.status == "open", _in_area(area))
            )
        ).one()
        result.append(Progress(area=area, **counts._asdict()))
    return result


async def _apply(
    session: AsyncSession, place: Place, data: PlaceUpdate, current: AdminPlace | None
):
    """Ghi các trường có gửi lên; trường khác giá trị cũ được khoá khỏi job nhập OSM."""
    sent = data.model_fields_set
    edited = set(place.edited_fields or [])

    if "name" in sent and data.name and data.name != place.name:
        place.name = data.name
        edited.add("name")
    if "category" in sent and data.category and data.category != place.category:
        place.category = data.category.value
        edited.add("category")
    if "address" in sent:
        address = data.address or None
        if address != place.address:
            place.address = address
            edited.add("address")
    if "opening_hours" in sent:
        raw = data.opening_hours or None
        if raw != (place.opening_hours or {}).get("raw"):
            intervals = parse_opening_hours(raw)
            if raw and intervals is None:
                raise HTTPException(
                    422, "Không đọc được giờ mở cửa. Ví dụ: 07:00-22:00; Su off hoặc 24/7"
                )
            place.opening_hours = {"raw": raw} if raw else None
            place.open_minutes = to_multirange(intervals)
            edited.add("opening_hours")
    if "location" in sent and data.location:
        moved = current is None or (
            abs(current.lat - data.location.lat) > 1e-6
            or abs(current.lng - data.location.lng) > 1e-6
        )
        if moved:
            place.geom = f"SRID=4326;POINT({data.location.lng} {data.location.lat})"
            edited.add("geom")
    if "status" in sent and data.status:
        place.status = data.status

    tags = None
    if "tags" in sent and data.tags is not None:
        tags = set(data.tags)
        unknown = tags - allowed_tags(place.category)
        if unknown:
            raise HTTPException(422, f"Tag không dùng cho loại này: {', '.join(sorted(unknown))}")

    place.edited_fields = sorted(edited) if place.source != "manual" else []
    place.verified_at = place.data_updated_at = func.now()
    place.verify_source = data.verify_source  # nguồn đi cùng lần kiểm này, không giữ của lần trước
    session.add(place)
    await session.flush()

    manual = [PlaceAttribute.place_id == place.id, PlaceAttribute.source == "manual"]
    if tags is not None:
        await session.execute(delete(PlaceAttribute).where(*manual))
        session.add_all(PlaceAttribute(place_id=place.id, key=k, source="manual") for k in tags)
    else:  # đổi loại thì bỏ tag không còn hợp lệ
        await session.execute(
            delete(PlaceAttribute).where(
                *manual, PlaceAttribute.key.not_in(allowed_tags(place.category))
            )
        )
    await session.commit()


@router.post("/places", response_model=AdminPlace, status_code=201)
async def create_place(data: PlaceCreate, session: AsyncSession = Depends(get_session)):
    place = Place(id=uuid.uuid4(), source="manual", name=data.name, category=data.category.value)
    place.source_id = place.id.hex
    place.status = "open"
    audit.record(session, "place_create", place.id, source=data.verify_source)
    await _apply(session, place, data, None)
    return await _load(session, place.id)


@router.patch("/places/{place_id}", response_model=AdminPlace)
async def update_place(
    place_id: uuid.UUID, data: PlaceUpdate, session: AsyncSession = Depends(get_session)
):
    place = await session.get(Place, place_id, with_for_update=True)
    if place is None:
        raise HTTPException(404, "Không tìm thấy địa điểm")
    current = await _load(session, place_id)
    changed = sorted(data.model_fields_set - {"verify_source"})
    audit.record(session, "place_edit", place.id, fields=changed, source=data.verify_source)
    await _apply(session, place, data, current)
    return await _load(session, place_id)
