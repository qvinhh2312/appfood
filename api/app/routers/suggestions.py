"""Người dùng thêm quán mà bản đồ chưa có.

Luồng: người dùng điền thông tin, máy chủ tìm quán trùng tên ở sát điểm đó (`/suggestions/same`);
đúng quán đó thì đánh giá đi vào quán có sẵn (đường đánh giá bình thường), không thì gửi quán mới
(`POST /suggestions`) và chờ người quản trị duyệt. Duyệt xong mới thành quán trên bản đồ, cùng bài
đánh giá của người gửi.
"""

import logging
import uuid
from datetime import date, datetime
from typing import Literal

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    Request,
    UploadFile,
)
from geoalchemy2 import Geography, Geometry
from pydantic import BaseModel, Field
from redis.asyncio import Redis
from redis.exceptions import RedisError
from sqlalchemy import cast, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import VN, settings
from app.db import get_session
from app.jobs.import_overture import same_name, words
from app.models import Place, PlaceSuggestion, Review, User
from app.routers.admin import require_admin
from app.routers.chat import get_redis
from app.routers.reviews import _photo, _ticks
from app.schemas import Category
from app.services import audit, criteria, identity, limits, photos
from app.services.accounts import current_user
from app.services.opening_hours import parse_opening_hours, to_multirange
from app.tags import allowed_tags, budget_tags

log = logging.getLogger("appfood.suggestions")
router = APIRouter(prefix="/suggestions", tags=["suggestions"])
admin = APIRouter(
    prefix="/admin/suggestions", tags=["admin"], dependencies=[Depends(require_admin)]
)

CATEGORIES = ("restaurant", "cafe", "other")
# Toạ độ người dùng chọn lệch vài chục mét so với toạ độ nguồn dữ liệu, nên 5 m sẽ bỏ sót gần hết
# quán trùng. 50 m vẫn đủ hẹp để hai quán khác nhau hiếm khi trùng cả tên.
SAME_M = 50
ADMIN_SAME_M = 150
MAX_PENDING = 10
MAX_TAGS = 8
MAX_PHOTOS = 4
EDIT_DAILY = 30
EDIT_DAILY_TOTAL = 1000
# Khung bao Hà Nội; ngoài đây thì chắc chắn chọn nhầm chỗ.
BOX = (20.55, 105.30, 21.45, 106.10)  # nam, tây, bắc, đông


class Same(BaseModel):
    id: uuid.UUID
    name: str
    address: str | None
    category: str
    meters: int
    photo: str | None = None  # ảnh của đánh giá đã duyệt, nếu quán có


class SameRequest(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)


class MySuggestion(BaseModel):
    id: uuid.UUID
    name: str
    category: str
    status: Literal["pending", "approved", "rejected"]
    created_at: datetime


class MineSuggestion(MySuggestion):
    lat: float
    lng: float
    address: str | None
    hours: str | None
    tags: list[str]
    rating: float
    text: str | None
    photos: list[str]
    contact: str | None
    kind_note: str | None
    criteria: dict[str, bool] | None
    purpose_note: str | None


class AdminSuggestion(BaseModel):
    id: uuid.UUID
    name: str
    category: str
    lat: float
    lng: float
    address: str | None
    opening_hours: str | None
    tags: list[str]
    rating: float
    text: str | None
    photos: list[str]
    author_name: str | None
    contact: str | None
    kind_note: str | None
    criteria: dict[str, bool] | None
    purpose_note: str | None
    status: str
    created_at: datetime
    signals: list[str]
    similar: list[Same]


class Decision(BaseModel):
    status: Literal["approved", "rejected"]
    # Thấy quán này đã có trên bản đồ thì chọn quán đó: bài đánh giá đi vào quán có sẵn.
    same_as: uuid.UUID | None = None
    # Quán loại "khác" do người dùng tự ghi: admin chọn loại thật khi duyệt thành quán mới.
    category: Category | None = None


async def near_same(
    session: AsyncSession, name: str, lat: float, lng: float, radius: int
) -> list[Same]:
    """Quán đang có trong bán kính, trùng tên (không dấu, bỏ chữ "quán", "cafe"...)."""
    here = cast(func.ST_SetSRID(func.ST_MakePoint(lng, lat), 4326), Geography)
    away = func.ST_Distance(Place.geom, here)
    rows = await session.execute(
        select(Place.id, Place.name, Place.address, Place.category, away)
        .where(
            Place.status == "open",
            func.ST_DWithin(Place.geom, here, radius),
        )
        .order_by(away)
        .limit(40)
    )
    mine = words(name)
    found = [r for r in rows if same_name(mine, words(r.name))][:5]
    if not found:
        return []
    shots = dict(
        (
            await session.execute(
                select(Review.place_id, Review.photos[1])
                .where(
                    Review.place_id.in_([r.id for r in found]),
                    Review.status == "approved",
                    func.cardinality(Review.photos) > 0,
                )
                .order_by(Review.created_at.desc())
            )
        ).all()
    )
    return [
        Same(
            id=r.id,
            name=r.name,
            address=r.address,
            category=r.category,
            meters=round(r[4]),
            photo=shots.get(r.id),
        )
        for r in found
    ]


@router.post("/same", response_model=list[Same])
async def same(
    body: SameRequest,
    session: AsyncSession = Depends(get_session),
    _user: User = Depends(current_user),
):
    """Có quán trùng tên ở sát điểm này chưa? Để người dùng nhận ra rồi đánh giá quán có sẵn."""
    return await near_same(session, body.name, body.lat, body.lng, SAME_M)


def _check(
    name: str,
    category: str,
    lat: float,
    lng: float,
    tags: list[str],
    hours: str,
    files: int,
    kind_note: str = "",
) -> tuple[str, set[str], str | None]:
    """Kiểm thông tin người dùng gửi, trả về tên gọn, tập tag và giờ mở đã làm sạch."""
    name = " ".join(name.split())
    if len(name) < 2:
        raise HTTPException(422, "Bạn ghi tên quán nhé.")
    if category not in CATEGORIES:
        raise HTTPException(422, "Chọn loại nơi nhé.")
    if category == "other" and len(" ".join(kind_note.split())) < 2:
        raise HTTPException(422, "Bạn ghi nơi này thuộc loại gì nhé (ví dụ: tạp hóa).")
    south, west, north, east = BOX
    if not (south <= lat <= north and west <= lng <= east):
        raise HTTPException(422, "Vị trí này nằm ngoài Hà Nội, bạn chọn lại nhé.")
    chosen = set(tags)
    if len(chosen) > MAX_TAGS or chosen - allowed_tags(category):
        raise HTTPException(422, "Đặc điểm đã chọn không dùng cho loại quán này.")
    if len(chosen & budget_tags(category)) > 1:
        raise HTTPException(422, "Chỉ chọn một khoảng giá.")
    raw_hours = hours.strip() or None
    if raw_hours and parse_opening_hours(raw_hours) is None:
        raise HTTPException(422, "Chưa đọc được giờ mở cửa. Ví dụ: 07:00-22:00 hoặc 24/7.")
    if files > MAX_PHOTOS:
        raise HTTPException(422, f"Tối đa {MAX_PHOTOS} ảnh.")
    return name, chosen, raw_hours


async def _read(files: list[UploadFile]) -> list[bytes]:
    try:
        return [photos.clean(await f.read(photos.MAX_BYTES + 1)) for f in files]
    except photos.PhotoError as error:
        raise HTTPException(422, str(error)) from error


@router.post("", status_code=202)
async def submit(
    request: Request,
    name: str = Form(min_length=2, max_length=80),
    category: str = Form(),
    lat: float = Form(ge=-90, le=90),
    lng: float = Form(ge=-180, le=180),
    rating: float = Form(ge=0.5, le=5, multiple_of=0.5),
    text: str = Form("", max_length=1000),
    address: str = Form("", max_length=200),
    hours: str = Form("", max_length=120),
    contact: str = Form("", max_length=120),
    kind_note: str = Form("", max_length=40),
    purpose_note: str = Form("", max_length=120),
    ticked: list[str] = Form(default=[], alias="criteria"),
    tags: list[str] = Form(default=[]),
    author_name: str = Form("", max_length=40),
    files: list[UploadFile] = File(default=[], alias="photos"),
    session: AsyncSession = Depends(get_session),
    redis: Redis = Depends(get_redis),
    user: User = Depends(current_user),
):
    name, chosen, raw_hours = _check(name, category, lat, lng, tags, hours, len(files), kind_note)
    ticks, _, _ = await _ticks(session, category, ticked)

    waiting = await session.scalar(
        select(func.count())
        .select_from(PlaceSuggestion)
        .where(PlaceSuggestion.user_id == user.id, PlaceSuggestion.status == "pending")
    )
    if waiting >= MAX_PENDING:
        raise HTTPException(
            429, "Bạn đang có nhiều quán chờ duyệt, đợi mình duyệt bớt rồi gửi tiếp nhé."
        )
    twin = await session.scalar(
        select(PlaceSuggestion.id)
        .where(
            PlaceSuggestion.user_id == user.id,
            PlaceSuggestion.status == "pending",
            func.lower(PlaceSuggestion.name) == name.lower(),
            func.ST_DWithin(
                PlaceSuggestion.geom,
                cast(func.ST_SetSRID(func.ST_MakePoint(lng, lat), 4326), Geography),
                ADMIN_SAME_M,
            ),
        )
        .limit(1)
    )
    if twin:
        raise HTTPException(409, "Bạn vừa gửi quán này rồi, đang chờ duyệt.")

    ip = identity.client_ip(request)
    try:
        over = await limits.take(
            redis, "suggest", ip, settings.suggest_daily_limit, settings.suggest_daily_limit_total
        )
    except RedisError as error:
        log.error("Redis lỗi: %s", type(error).__name__)
        raise HTTPException(503, "Tạm thời chưa nhận được quán mới.") from error
    if over:
        raise HTTPException(429, "Hôm nay bạn đã gửi đủ quán mới, mai gửi tiếp nhé.")

    saved = [photos.save(image) for image in await _read(files)]
    suggestion = PlaceSuggestion(
        user_id=user.id,
        name=name,
        category=category,
        geom=f"SRID=4326;POINT({lng} {lat})",
        address=" ".join(address.split()) or None,
        opening_hours=raw_hours,
        tags=sorted(chosen),
        rating=rating,
        body=text.strip() or None,
        photos=saved,
        author_name=author_name.strip() or user.name,
        contact=" ".join(contact.split()) or None,
        kind_note=(" ".join(kind_note.split()) or None) if category == "other" else None,
        purpose_note=(" ".join(purpose_note.split()) or None) if category == "other" else None,
        criteria=ticks,
        author_hash=limits.who(ip),
    )
    session.add(suggestion)
    try:
        await session.commit()
    except IntegrityError as error:
        photos.remove(saved)
        raise HTTPException(409, "Chưa lưu được, bạn thử lại nhé.") from error
    return {"ok": True, "id": str(suggestion.id)}


def _mine(s: PlaceSuggestion, lat: float, lng: float) -> MineSuggestion:
    return MineSuggestion(
        id=s.id,
        name=s.name,
        category=s.category,
        status=s.status,
        created_at=s.created_at,
        lat=lat,
        lng=lng,
        address=s.address,
        hours=s.opening_hours,
        tags=s.tags,
        rating=s.rating,
        text=s.body,
        photos=s.photos,
        contact=s.contact,
        kind_note=s.kind_note,
        criteria=s.criteria,
        purpose_note=s.purpose_note,
    )


@router.get("/mine", response_model=list[MineSuggestion])
async def mine(user: User = Depends(current_user), session: AsyncSession = Depends(get_session)):
    """Các quán bạn đã gửi, kèm trạng thái; quán đang chờ duyệt thì sửa được."""
    rows = list(
        await session.scalars(
            select(PlaceSuggestion)
            .where(PlaceSuggestion.user_id == user.id)
            .order_by(PlaceSuggestion.created_at.desc())
            .limit(30)
        )
    )
    spots = await _lat_lng(session, [s.id for s in rows])
    return [_mine(s, *spots[s.id]) for s in rows]


@router.get("/mine/photos/{name}")
async def my_photo(
    name: str, user: User = Depends(current_user), session: AsyncSession = Depends(get_session)
):
    """Ảnh của quán bạn đã gửi, chưa duyệt cũng xem được, chỉ người gửi."""
    owned = await session.scalar(
        select(PlaceSuggestion.id).where(
            PlaceSuggestion.user_id == user.id, PlaceSuggestion.photos.contains([name])
        )
    )
    if owned is None:
        raise HTTPException(404, "Không tìm thấy ảnh")
    return _photo(name)


@router.put("/{suggestion_id}", response_model=MineSuggestion)
async def edit(
    suggestion_id: uuid.UUID,
    request: Request,
    name: str = Form(min_length=2, max_length=80),
    category: str = Form(),
    lat: float = Form(ge=-90, le=90),
    lng: float = Form(ge=-180, le=180),
    rating: float = Form(ge=0.5, le=5, multiple_of=0.5),
    text: str = Form("", max_length=1000),
    address: str = Form("", max_length=200),
    hours: str = Form("", max_length=120),
    contact: str = Form("", max_length=120),
    kind_note: str = Form("", max_length=40),
    purpose_note: str = Form("", max_length=120),
    ticked: list[str] = Form(default=[], alias="criteria"),
    tags: list[str] = Form(default=[]),
    keep: list[str] = Form(default=[]),
    files: list[UploadFile] = File(default=[], alias="photos"),
    session: AsyncSession = Depends(get_session),
    redis: Redis = Depends(get_redis),
    user: User = Depends(current_user),
):
    """Sửa quán đang chờ duyệt. `keep`: ảnh cũ muốn giữ, ảnh cũ khác bị bỏ."""
    s = await session.get(PlaceSuggestion, suggestion_id, with_for_update=True)
    if s is None or s.user_id != user.id:
        raise HTTPException(404, "Không tìm thấy quán đã gửi")
    if s.status != "pending":
        raise HTTPException(409, "Quán này đã được xử lý, không sửa được nữa.")
    kept = [p for p in s.photos if p in set(keep)]
    name, chosen, raw_hours = _check(
        name, category, lat, lng, tags, hours, len(kept) + len(files), kind_note
    )
    ticks, _, _ = await _ticks(session, category, ticked)
    ip = identity.client_ip(request)
    try:
        over = await limits.take(redis, "suggest_edit", ip, EDIT_DAILY, EDIT_DAILY_TOTAL)
    except RedisError as error:
        log.error("Redis lỗi: %s", type(error).__name__)
        raise HTTPException(503, "Tạm thời chưa sửa được.") from error
    if over:
        raise HTTPException(429, "Hôm nay bạn sửa nhiều lần rồi, mai sửa tiếp nhé.")
    saved = [photos.save(image) for image in await _read(files)]
    dropped = [p for p in s.photos if p not in kept]
    s.name, s.category = name, category
    s.geom = f"SRID=4326;POINT({lng} {lat})"
    s.address = " ".join(address.split()) or None
    s.opening_hours, s.tags, s.rating = raw_hours, sorted(chosen), rating
    s.body = text.strip() or None
    s.contact = " ".join(contact.split()) or None
    s.kind_note = (" ".join(kind_note.split()) or None) if category == "other" else None
    s.purpose_note = (" ".join(purpose_note.split()) or None) if category == "other" else None
    s.criteria = ticks
    s.photos = [*kept, *saved]
    try:
        await session.commit()
    except IntegrityError as error:
        await session.rollback()
        photos.remove(saved)
        raise HTTPException(409, "Chưa lưu được, bạn thử lại nhé.") from error
    photos.remove(dropped)
    await session.refresh(s)
    return _mine(s, lat, lng)


async def _lat_lng(session: AsyncSession, ids: list[uuid.UUID]) -> dict:
    point = cast(PlaceSuggestion.geom, Geometry)
    rows = await session.execute(
        select(PlaceSuggestion.id, func.ST_Y(point), func.ST_X(point)).where(
            PlaceSuggestion.id.in_(ids)
        )
    )
    return {sid: (lat, lng) for sid, lat, lng in rows}


@admin.get("", response_model=list[AdminSuggestion])
async def queue(
    status: Literal["pending", "approved", "rejected"] = "pending",
    limit: int = Query(30, ge=1, le=100),
    session: AsyncSession = Depends(get_session),
):
    rows = list(
        await session.scalars(
            select(PlaceSuggestion)
            .where(PlaceSuggestion.status == status)
            .order_by(PlaceSuggestion.created_at)
            .limit(limit)
        )
    )
    spots = await _lat_lng(session, [s.id for s in rows])
    out = []
    for s in rows:
        lat, lng = spots[s.id]
        author = await session.get(User, s.user_id)
        age = (datetime.now(VN) - author.created_at).days if author and author.created_at else None
        signals = []
        if age is not None and age < 7:
            signals.append("Tài khoản mới dưới 7 ngày")
        out.append(
            AdminSuggestion(
                id=s.id,
                name=s.name,
                category=s.category,
                lat=lat,
                lng=lng,
                address=s.address,
                opening_hours=s.opening_hours,
                tags=s.tags,
                rating=s.rating,
                text=s.body,
                photos=s.photos,
                author_name=s.author_name,
                contact=s.contact,
                kind_note=s.kind_note,
                criteria=s.criteria,
                purpose_note=s.purpose_note,
                status=s.status,
                created_at=s.created_at,
                signals=signals,
                similar=await near_same(session, s.name, lat, lng, ADMIN_SAME_M),
            )
        )
    return out


@admin.get("/photos/{name}")
async def pending_photo(name: str):
    return _photo(name)


@admin.put("/{suggestion_id}", response_model=MySuggestion)
async def decide(
    suggestion_id: uuid.UUID, body: Decision, session: AsyncSession = Depends(get_session)
):
    s = await session.get(PlaceSuggestion, suggestion_id, with_for_update=True)
    if s is None:
        raise HTTPException(404, "Không tìm thấy quán đề xuất")
    if s.status != "pending":
        raise HTTPException(409, "Quán này đã được xử lý rồi.")
    if body.status == "rejected":
        gone, s.photos = list(s.photos), []
        s.status, s.reviewed_at = "rejected", func.now()
        audit.record(session, "suggestion_rejected", s.id)
        await session.commit()
        photos.remove(gone)
        await session.refresh(s)
        return MySuggestion(
            id=s.id, name=s.name, category=s.category, status=s.status, created_at=s.created_at
        )

    if body.same_as:
        place = await session.get(Place, body.same_as)
        if place is None:
            raise HTTPException(404, "Không tìm thấy quán đã chọn")
    else:
        if s.category == "other" and body.category is None:
            raise HTTPException(
                422, f"Chọn loại cho nơi này (người gửi ghi: {s.kind_note or 'không rõ'})."
            )
        raw = s.opening_hours
        intervals = parse_opening_hours(raw)
        place = Place(
            id=uuid.uuid4(),
            source="user",
            source_id=s.id.hex,
            name=s.name,
            category=body.category.value if s.category == "other" else s.category,
            geom=s.geom,
            address=s.address,
            opening_hours={"raw": raw} if raw else None,
            open_minutes=to_multirange(intervals) if raw else None,
            origin="Người dùng đề xuất",
            source_date=date.today(),
            status="open",
        )
        session.add(place)
        await session.flush()
    # Tiêu chí người dùng tick theo loại cafe hoặc quán ăn; quán duyệt thành loại khác thì bỏ.
    known = {c.code: c for c in await criteria.current(session, place.category)}
    ticks = {code: good for code, good in (s.criteria or {}).items() if code in known}
    tags = set(s.tags)
    for code, good in ticks.items():
        if known[code].tag:
            (tags.add if good else tags.discard)(known[code].tag)
    session.add(
        Review(
            place_id=place.id,
            user_id=s.user_id,
            rating=s.rating,
            body=s.body,
            author_name=s.author_name,
            tags=sorted(tags),
            criteria=ticks or None,
            criteria_version=next(iter(known.values())).version if ticks else None,
            photos=s.photos,
            author_hash=s.author_hash,
            status="approved",
            reviewed_at=func.now(),
        )
    )
    s.place_id, s.status, s.reviewed_at = place.id, "approved", func.now()
    audit.record(
        session, "suggestion_approved", s.id, place=str(place.id), merged=bool(body.same_as)
    )
    try:
        await session.commit()
    except IntegrityError as error:  # người này đã đánh giá quán đó rồi
        await session.rollback()
        raise HTTPException(
            409, "Người gửi đã có đánh giá ở quán này, chọn từ chối hoặc quán khác."
        ) from error
    await session.refresh(s)
    return MySuggestion(
        id=s.id, name=s.name, category=s.category, status=s.status, created_at=s.created_at
    )
