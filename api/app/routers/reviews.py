"""Đánh giá kèm ảnh. Phải đăng nhập mới viết được, và chờ người quản trị duyệt mới hiện."""

import logging
import uuid

import anthropic
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse
from geoalchemy2 import Geography
from redis.asyncio import Redis
from redis.exceptions import RedisError
from sqlalchemy import cast, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.db import get_session
from app.models import Place, Review, User
from app.routers.admin import require_admin
from app.routers.chat import get_optional_client, get_redis
from app.schemas import AdminReview, AdminReviewList, ReviewDecision, ReviewOut, ReviewStatus
from app.services import aspects, limits, photos
from app.services.accounts import current_user
from app.tags import allowed_tags

router = APIRouter(tags=["reviews"])
admin = APIRouter(prefix="/admin/reviews", tags=["admin"], dependencies=[Depends(require_admin)])
log = logging.getLogger("appfood.reviews")

MAX_PHOTOS = 4
MAX_TAGS = 12
CHECK_IN_METERS = 150  # mục 15: gửi ngay tại quán thì đáng tin hơn


def review_out(review: Review) -> dict:
    return {
        "id": review.id,
        "place_id": review.place_id,
        "rating": review.rating,
        "text": review.body,
        "author_name": review.author_name,
        "tags": review.tags,
        "photos": review.photos,
        "verified": review.verified,
        "status": review.status,
        "created_at": review.created_at,
    }


@router.get("/places/{place_id}/reviews", response_model=list[ReviewOut])
async def listing(place_id: uuid.UUID, session: AsyncSession = Depends(get_session)):
    """Có ảnh và gửi tại quán đứng trước, rồi tới mới nhất."""
    rows = await session.execute(
        select(Review, User.public)
        .outerjoin(User, User.id == Review.user_id)
        .where(Review.place_id == place_id, Review.status == "approved")
        .order_by(
            (func.cardinality(Review.photos) > 0).desc(),
            Review.verified.desc(),
            Review.created_at.desc(),
        )
        .limit(50)
    )
    return [
        ReviewOut.model_validate(review_out(r) | {"author_id": r.user_id if public else None})
        for r, public in rows
    ]


@router.post("/places/{place_id}/reviews", status_code=202)
async def submit(
    place_id: uuid.UUID,
    request: Request,
    rating: float = Form(ge=0.5, le=5, multiple_of=0.5),
    text: str = Form("", max_length=1000),
    author_name: str = Form("", max_length=40),
    tags: list[str] = Form(default=[]),
    lat: float | None = Form(None, ge=-90, le=90),
    lng: float | None = Form(None, ge=-180, le=180),
    files: list[UploadFile] = File(default=[], alias="photos"),
    session: AsyncSession = Depends(get_session),
    redis: Redis = Depends(get_redis),
    user: User = Depends(current_user),
):
    place = await session.get(Place, place_id)
    if place is None:
        raise HTTPException(404, "Không tìm thấy địa điểm")
    if len(files) > MAX_PHOTOS:
        raise HTTPException(422, f"Mỗi đánh giá tối đa {MAX_PHOTOS} ảnh.")
    chosen = sorted(set(tags))
    if len(chosen) > MAX_TAGS or set(chosen) - allowed_tags(place.category):
        raise HTTPException(422, "Đặc điểm đã chọn không dùng cho quán này.")

    ip = request.client.host if request.client else "unknown"
    try:
        reason = await limits.take(
            redis, "review", ip, settings.review_daily_limit, settings.review_daily_limit_total
        )
    except RedisError as error:
        log.error("Redis lỗi: %s", type(error).__name__)
        raise HTTPException(503, "Tạm thời không nhận được đánh giá") from error
    if reason:
        raise HTTPException(429, "Hôm nay bạn đã gửi đủ đánh giá, mai gửi tiếp nhé.")

    try:
        images = [photos.clean(await f.read(photos.MAX_BYTES + 1)) for f in files]
    except photos.PhotoError as error:
        raise HTTPException(422, str(error)) from error

    verified = False
    if lat is not None and lng is not None:  # chỉ dùng để so khoảng cách, không lưu
        here = cast(func.ST_SetSRID(func.ST_MakePoint(lng, lat), 4326), Geography)
        away = await session.scalar(
            select(func.ST_Distance(Place.geom, here)).where(Place.id == place_id)
        )
        verified = away <= CHECK_IN_METERS

    saved = [photos.save(image) for image in images]
    session.add(
        Review(
            place_id=place_id,
            rating=rating,
            body=text.strip() or None,
            author_name=author_name.strip() or user.name,
            tags=chosen,
            photos=saved,
            verified=verified,
            author_hash=limits.who(ip),
            user_id=user.id,
        )
    )
    try:
        await session.commit()
    except IntegrityError as error:
        photos.remove(saved)
        raise HTTPException(409, "Bạn đã gửi đánh giá cho quán này rồi.") from error
    return {"ok": True, "verified": verified}


def _photo(name: str) -> FileResponse:
    path = photos.folder() / name
    if not photos.NAME.match(name) or not path.is_file():
        raise HTTPException(404, "Không tìm thấy ảnh")
    return FileResponse(
        path, media_type="image/jpeg", headers={"X-Content-Type-Options": "nosniff"}
    )


@router.get("/photos/{name}")
async def photo(name: str, session: AsyncSession = Depends(get_session)):
    """Chỉ ảnh của đánh giá đã duyệt mới xem được."""
    approved = await session.scalar(
        select(Review.id)
        .where(Review.photos.contains([name]), Review.status == "approved")
        .limit(1)
    )
    if approved is None:
        raise HTTPException(404, "Không tìm thấy ảnh")
    return _photo(name)


@admin.get("", response_model=AdminReviewList)
async def queue(
    status: ReviewStatus = "pending",
    offset: int = Query(0, ge=0),
    limit: int = Query(30, ge=1, le=100),
    session: AsyncSession = Depends(get_session),
):
    total = await session.scalar(
        select(func.count()).select_from(Review).where(Review.status == status)
    )
    rows = await session.execute(
        select(Review, Place.name)
        .join(Place, Place.id == Review.place_id)
        .where(Review.status == status)
        .order_by(Review.created_at, Review.id)
        .offset(offset)
        .limit(limit)
    )
    return AdminReviewList(
        reviews=[
            AdminReview.model_validate(review_out(r) | {"place_name": name}) for r, name in rows
        ],
        total=total,
    )


@admin.get("/photos/{name}")
async def pending_photo(name: str):
    return _photo(name)


@admin.put("/{review_id}", response_model=ReviewOut)
async def decide(
    review_id: uuid.UUID,
    body: ReviewDecision,
    session: AsyncSession = Depends(get_session),
    client: anthropic.AsyncAnthropic | None = Depends(get_optional_client),
):
    review = await session.get(Review, review_id, with_for_update=True)
    if review is None:
        raise HTTPException(404, "Không tìm thấy đánh giá")
    removed = []
    if body.status == "rejected":  # không giữ ảnh đã bị từ chối
        removed, review.photos = list(review.photos), []
    review.status = body.status
    review.reviewed_at = func.now()
    await session.commit()
    photos.remove(removed)
    await session.refresh(review)
    # Duyệt xong mới đọc khía cạnh: AI lỗi thì đánh giá vẫn hiện, chỉ thiếu điểm riêng.
    if review.status == "approved" and review.body and review.aspects is None and client:
        category = await session.scalar(select(Place.category).where(Place.id == review.place_id))
        try:
            review.aspects = await aspects.rate(client, category, review.body)
            await session.commit()
        except anthropic.APIError as error:
            log.error("Không chấm được khía cạnh: %s", type(error).__name__)
        await session.refresh(review)
    return ReviewOut.model_validate(review_out(review))
