"""Đánh giá kèm ảnh. Phải đăng nhập mới viết được, và chờ người quản trị duyệt mới hiện."""

import logging
import uuid

import anthropic
from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    Request,
    Response,
    UploadFile,
)
from fastapi.responses import FileResponse
from geoalchemy2 import Geography
from redis.asyncio import Redis
from redis.exceptions import RedisError
from sqlalchemy import cast, delete, func, literal, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.db import get_session
from app.models import Place, Report, Review, ReviewHelpful, User
from app.routers.admin import require_admin
from app.routers.chat import get_optional_client, get_redis
from app.routers.me import _quota
from app.routers.places import helpful_count
from app.schemas import (
    AdminReview,
    AdminReviewList,
    MyReview,
    ReviewDecision,
    ReviewOut,
    ReviewStatus,
    TeamMember,
)
from app.services import aspects, audit, blocks, criteria, identity, limits, moderation, photos
from app.services.accounts import current_user, optional_user
from app.tags import allowed_tags, budget_tags

router = APIRouter(tags=["reviews"])
admin = APIRouter(prefix="/admin/reviews", tags=["admin"], dependencies=[Depends(require_admin)])
log = logging.getLogger("appfood.reviews")

MAX_PHOTOS = 4
MAX_TAGS = 12
CHECK_IN_METERS = 150  # mục 15: gửi ngay tại quán thì đáng tin hơn


def review_out(review: Review) -> dict:
    return {
        "criteria": review.criteria or {},
        "updated_at": review.updated_at,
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
async def listing(
    place_id: uuid.UUID,
    viewer: User | None = Depends(optional_user),
    session: AsyncSession = Depends(get_session),
):
    """Nhiều người thấy hữu ích đứng trước, rồi tới đánh giá cụ thể hơn (có ảnh, gửi tại quán,
    chấm nhiều tiêu chí, viết dài), rồi mới nhất. Ảnh trên trang quán theo đúng thứ tự này. Không
    bày cho người xem đánh giá của người họ đã chặn và đánh giá chính họ đã báo cáo."""
    muted = await blocks.blocked_by(session, viewer)
    apart = await blocks.apart(session, viewer)
    shown = [Review.place_id == place_id, Review.status == "approved"]
    if viewer:
        reported = select(Report.review_id).where(
            Report.reporter_id == viewer.id, Report.review_id.is_not(None)
        )
        shown.append(Review.id.not_in(reported))
        shown.append(Review.user_id.is_(None) | Review.user_id.not_in(muted))
    helpful = helpful_count()
    helped = (
        select(ReviewHelpful.review_id)
        .where(ReviewHelpful.review_id == Review.id, ReviewHelpful.user_id == viewer.id)
        .correlate(Review)
        .exists()
        if viewer
        else literal(False)
    )
    ticks = func.coalesce(
        select(func.count()).select_from(func.jsonb_object_keys(Review.criteria)).scalar_subquery(),
        0,
    )
    rows = await session.execute(
        select(Review, User.public, User.team, helpful.label("helpful"), helped.label("helped"))
        .outerjoin(User, User.id == Review.user_id)
        .where(*shown)
        .order_by(
            helpful.desc(),
            (func.cardinality(Review.photos) > 0).desc(),
            Review.verified.desc(),
            (ticks * 40 + func.coalesce(func.length(Review.body), 0)).desc(),
            Review.created_at.desc(),
        )
        .limit(50)
    )
    return [
        ReviewOut.model_validate(
            review_out(r)
            | {
                "author_id": r.user_id if public and r.user_id not in apart else None,
                "team": bool(team),
                "mine": bool(viewer and r.user_id == viewer.id),
                "helpful": count,
                "helped": bool(did),
            }
        )
        for r, public, team, count, did in rows
    ]


async def _votable(session: AsyncSession, review_id: uuid.UUID, user: User) -> None:
    review = await session.get(Review, review_id)
    if review is None or review.status != "approved":
        raise HTTPException(404, "Không tìm thấy đánh giá")
    if review.user_id == user.id:
        raise HTTPException(422, "Đây là đánh giá của bạn.")


@router.put("/reviews/{review_id}/helpful", status_code=204)
async def mark_helpful(
    review_id: uuid.UUID,
    request: Request,
    session: AsyncSession = Depends(get_session),
    redis: Redis = Depends(get_redis),
    user: User = Depends(current_user),
):
    await _quota(redis, request)
    await _votable(session, review_id, user)
    await session.execute(
        insert(ReviewHelpful).values(review_id=review_id, user_id=user.id).on_conflict_do_nothing()
    )
    await session.commit()
    return Response(status_code=204)


@router.delete("/reviews/{review_id}/helpful", status_code=204)
async def unmark_helpful(
    review_id: uuid.UUID,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(current_user),
):
    await session.execute(
        delete(ReviewHelpful).where(
            ReviewHelpful.review_id == review_id, ReviewHelpful.user_id == user.id
        )
    )
    await session.commit()
    return Response(status_code=204)


def _current(place_id: uuid.UUID, user: User):
    """Đánh giá còn hiệu lực của một người cho một quán (bị từ chối thì được viết lại từ đầu)."""
    return select(Review).where(
        Review.place_id == place_id, Review.user_id == user.id, Review.status != "rejected"
    )


@router.get("/places/{place_id}/reviews/mine", response_model=MyReview | None)
async def mine(
    place_id: uuid.UUID,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(current_user),
):
    review = await session.scalar(_current(place_id, user))
    if review is None:
        return None
    return MyReview.model_validate(review_out(review) | {"status": review.status})


async def _ticks(session: AsyncSession, category: str, chosen: list[str]):
    """Đọc "mã:good" và "mã:bad". Trả về (lựa chọn, version, tag theo mã)."""
    if not chosen:
        return None, None, {}
    known = {c.code: c for c in await criteria.current(session, category)}
    ticks = {}
    for item in chosen:
        code, _, choice = item.partition(":")
        if code not in known or code in ticks or choice not in ("good", "bad"):
            raise HTTPException(422, "Tiêu chí đã chọn không dùng cho quán này.")
        ticks[code] = choice == "good"
    tags = {code: known[code].tag for code in ticks if known[code].tag}
    return ticks, next(iter(known.values())).version, tags


@router.post("/places/{place_id}/reviews", status_code=202)
async def submit(
    place_id: uuid.UUID,
    request: Request,
    rating: float = Form(ge=0.5, le=5, multiple_of=0.5),
    text: str = Form("", max_length=1000),
    author_name: str = Form("", max_length=40),
    tags: list[str] = Form(default=[]),
    ticked: list[str] = Form(default=[], alias="criteria"),
    drop: list[str] = Form(default=[]),  # khi sửa: ảnh cũ muốn bỏ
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
    chosen = set(tags)
    if len(chosen) > MAX_TAGS or chosen - allowed_tags(place.category):
        raise HTTPException(422, "Đặc điểm đã chọn không dùng cho quán này.")
    if len(chosen & budget_tags(place.category)) > 1:
        raise HTTPException(422, "Chỉ chọn một khoảng giá đã trả.")
    ticks, version, linked = await _ticks(session, place.category, ticked)
    # Khen một tiêu chí cũng là nói quán có đặc điểm đó; chê thì gỡ đặc điểm.
    for code, tag in linked.items():
        (chosen.add if ticks[code] else chosen.discard)(tag)
    old = await session.scalar(_current(place_id, user).with_for_update())
    kept = [name for name in old.photos if name not in drop] if old else []
    if len(kept) + len(files) > MAX_PHOTOS:
        raise HTTPException(422, f"Mỗi đánh giá tối đa {MAX_PHOTOS} ảnh.")

    ip = identity.client_ip(request)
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
    values = {
        "rating": rating,
        "body": text.strip() or None,
        "author_name": author_name.strip() or user.name,
        "tags": sorted(chosen),
        "criteria": ticks,
        "criteria_version": version,
        "photos": kept + saved,
        "author_hash": limits.who(ip),
    }
    gone = []
    if old:
        # Đã sửa thì phải duyệt lại, và đọc lại khía cạnh từ chữ mới.
        gone = [name for name in old.photos if name not in kept]
        values |= {"status": "pending", "aspects": None, "reviewed_at": None}
        values |= {"updated_at": func.now(), "verified": verified or old.verified}
        verified = values["verified"]
        # Lượt "hữu ích" là cho bản cũ.
        await session.execute(delete(ReviewHelpful).where(ReviewHelpful.review_id == old.id))
        for name, value in values.items():
            setattr(old, name, value)
    else:
        session.add(Review(place_id=place_id, user_id=user.id, verified=verified, **values))
    try:
        await session.commit()
    except IntegrityError as error:  # hai lần gửi đua nhau
        photos.remove(saved)
        raise HTTPException(409, "Bạn vừa gửi đánh giá này rồi.") from error
    photos.remove(gone)
    return {"ok": True, "verified": verified, "updated": old is not None}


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
    rows = list(rows)
    notes = await moderation.signals(session, [r for r, _ in rows])
    return AdminReviewList(
        reviews=[
            AdminReview.model_validate(review_out(r) | {"place_name": name, "signals": notes[r.id]})
            for r, name in rows
        ],
        total=total,
    )


@admin.put("/team", status_code=204)
async def team_member(body: TeamMember, session: AsyncSession = Depends(get_session)):
    user = await session.scalar(select(User).where(User.email == body.email.strip().lower()))
    if user is None:
        raise HTTPException(404, "Không có tài khoản dùng email này")
    user.team = body.team
    audit.record(session, "team_on" if body.team else "team_off", user.id)
    await session.commit()
    return Response(status_code=204)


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
    if body.updated_at != review.updated_at:
        raise HTTPException(409, "Người viết vừa sửa đánh giá này, tải lại để đọc bản mới.")
    removed = []
    if body.status == "rejected":  # không giữ ảnh đã bị từ chối
        removed, review.photos = list(review.photos), []
    review.status = body.status
    review.reviewed_at = func.now()
    audit.record(session, f"review_{body.status}", review.id)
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
