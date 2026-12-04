"""Báo sai thông tin quán, báo cáo đánh giá và người dùng, chặn, và hàng chờ xử lý.

Khách báo sai thông tin quán được. Báo cáo đánh giá hay người dùng, và chặn, thì cần
đăng nhập. Người quản trị quyết định từng đối tượng; không có gì tự ẩn theo số lượt báo.
"""

import logging
import uuid
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from redis.asyncio import Redis
from redis.exceptions import RedisError
from sqlalchemy import delete, func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.db import get_session
from app.models import AdminAction, Block, Follow, Place, PlaceList, Report, Review, User
from app.routers.admin import require_admin
from app.routers.chat import get_redis
from app.schemas import (
    AdminActionOut,
    PersonRef,
    ReportDecision,
    ReportedItem,
    ReportList,
    ReportRequest,
)
from app.services import audit, identity, limits, photos
from app.services.accounts import current_user, optional_user

router = APIRouter(tags=["reports"])
admin = APIRouter(prefix="/admin", tags=["admin"], dependencies=[Depends(require_admin)])
log = logging.getLogger("appfood.reports")

KEEP_RESOLVED = timedelta(days=180)
REASONS = {
    "place": {
        "closed": "Quán đã đóng cửa",
        "location": "Sai địa chỉ hoặc vị trí",
        "hours": "Sai giờ mở cửa",
        "price": "Sai giá",
        "name": "Sai tên quán",
        "duplicate": "Trùng với quán khác",
        "other": "Chuyện khác",
    },
    "review": {
        "spam": "Quảng cáo hoặc rác",
        "fake": "Có vẻ không thật",
        "abuse": "Xúc phạm, công kích",
        "privacy": "Lộ thông tin riêng của người khác",
        "other": "Chuyện khác",
    },
    "person": {
        "spam": "Quảng cáo hoặc rác",
        "impersonation": "Giả mạo người khác",
        "abuse": "Xúc phạm, quấy rối",
        "other": "Chuyện khác",
    },
}
# Việc làm kèm khi xử lý xong một đối tượng.
ACTIONS = {
    "place": ("close_temp", "close_perm"),
    "review": ("remove_review",),
    "person": ("make_private",),
}


@router.get("/report-reasons", response_model=dict[str, dict[str, str]])
async def reasons():
    return REASONS


async def _quota(redis: Redis, request: Request) -> str:
    ip = identity.client_ip(request)
    try:
        over = await limits.take(
            redis, "report", ip, settings.report_daily_limit, settings.report_daily_limit_total
        )
    except RedisError as error:
        log.error("Redis lỗi: %s", type(error).__name__)
        raise HTTPException(503, "Chưa gửi được báo cáo, bạn thử lại sau.") from error
    if over:
        raise HTTPException(429, "Hôm nay đã nhận đủ báo cáo, mai bạn gửi tiếp nhé.")
    return ip


async def _file(
    session: AsyncSession,
    kind: str,
    target: uuid.UUID,
    body: ReportRequest,
    user: User | None,
    ip: str,
) -> None:
    if body.reason not in REASONS[kind]:
        raise HTTPException(422, "Lý do không có trong danh sách.")
    # Khách không cần mã máy: mỗi mạng một báo cáo đang mở cho một đối tượng.
    reporter = user.device_hash if user else f"net:{limits.who(ip)}"
    column = getattr(Report, f"{kind}_id")
    values = {"reason": body.reason, "note": body.note or None, "net_hash": limits.who(ip)}
    await session.execute(
        delete(Report).where(
            Report.status != "open", Report.resolved_at < datetime.now(UTC) - KEEP_RESOLVED
        )
    )
    changed = await session.execute(
        update(Report)
        .where(Report.reporter_hash == reporter, column == target, Report.status == "open")
        .values(**values)
    )
    if not changed.rowcount:
        session.add(
            Report(
                kind=kind,
                reporter_hash=reporter,
                reporter_id=user.id if user else None,
                **{f"{kind}_id": target},
                **values,
            )
        )
    try:
        await session.commit()
    except IntegrityError:  # bấm hai lần đua nhau: báo cáo kia đã vào
        await session.rollback()


@router.post("/places/{place_id}/reports", status_code=202)
async def report_place(
    place_id: uuid.UUID,
    body: ReportRequest,
    request: Request,
    user: User | None = Depends(optional_user),
    session: AsyncSession = Depends(get_session),
    redis: Redis = Depends(get_redis),
):
    ip = await _quota(redis, request)
    if await session.get(Place, place_id) is None:
        raise HTTPException(404, "Không tìm thấy địa điểm")
    await _file(session, "place", place_id, body, user, ip)
    return {"ok": True}


@router.post("/reviews/{review_id}/report", status_code=202)
async def report_review(
    review_id: uuid.UUID,
    body: ReportRequest,
    request: Request,
    user: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
    redis: Redis = Depends(get_redis),
):
    ip = await _quota(redis, request)
    review = await session.get(Review, review_id)
    if review is None or review.status != "approved":
        raise HTTPException(404, "Không tìm thấy đánh giá")
    if review.user_id == user.id:
        raise HTTPException(422, "Đây là đánh giá của bạn.")
    await _file(session, "review", review_id, body, user, ip)
    return {"ok": True}


async def _other(session: AsyncSession, person_id: uuid.UUID, user: User) -> User:
    """Người khác đang để hồ sơ công khai."""
    if person_id == user.id:
        raise HTTPException(422, "Đây là bạn mà.")
    person = await session.get(User, person_id)
    if person is None or not person.public:
        raise HTTPException(404, "Hồ sơ này không công khai")
    return person


@router.post("/people/{person_id}/report", status_code=202)
async def report_person(
    person_id: uuid.UUID,
    body: ReportRequest,
    request: Request,
    user: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
    redis: Redis = Depends(get_redis),
):
    ip = await _quota(redis, request)
    await _other(session, person_id, user)
    await _file(session, "person", person_id, body, user, ip)
    return {"ok": True}


@router.get("/blocks", response_model=list[PersonRef])
async def blocked(user: User = Depends(current_user), session: AsyncSession = Depends(get_session)):
    rows = await session.execute(
        select(User.id, User.name)
        .join(Block, Block.blocked_id == User.id)
        .where(Block.blocker_id == user.id)
        .order_by(Block.created_at.desc())
    )
    return [PersonRef(id=i, name=name) for i, name in rows]


@router.put("/people/{person_id}/block", status_code=204)
async def block(
    person_id: uuid.UUID,
    request: Request,
    user: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
    redis: Redis = Depends(get_redis),
):
    await _quota(redis, request)
    await _other(session, person_id, user)
    await session.execute(
        insert(Block).values(blocker_id=user.id, blocked_id=person_id).on_conflict_do_nothing()
    )
    pair = (user.id, person_id)
    await session.execute(
        delete(Follow).where(Follow.follower_id.in_(pair), Follow.followee_id.in_(pair))
    )
    await session.commit()
    return Response(status_code=204)


@router.delete("/people/{person_id}/block", status_code=204)
async def unblock(
    person_id: uuid.UUID,
    user: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
):
    await session.execute(
        delete(Block).where(Block.blocker_id == user.id, Block.blocked_id == person_id)
    )
    await session.commit()
    return Response(status_code=204)


@admin.get("/reports", response_model=ReportList)
async def queue(limit: int = Query(50, ge=1, le=100), session: AsyncSession = Depends(get_session)):
    """Gộp theo đối tượng, nhiều mạng báo nhất đứng trước."""
    target = func.coalesce(Report.place_id, Report.review_id, Report.person_id)
    people = func.count(Report.net_hash.distinct())
    grouped = (
        select(
            Report.kind,
            target.label("target"),
            people.label("people"),
            func.min(Report.created_at).label("since"),
            func.array_agg(Report.reason).label("reasons"),
            func.array_agg(Report.note).filter(Report.note.is_not(None)).label("notes"),
        )
        .where(Report.status == "open")
        .group_by(Report.kind, target)
    )
    total = await session.scalar(select(func.count()).select_from(grouped.subquery()))
    rows = list(await session.execute(grouped.order_by(people.desc(), "since").limit(limit)))
    items = []
    for row in rows:
        item = ReportedItem(
            kind=row.kind,
            target_id=row.target,
            people=row.people,
            since=row.since,
            reasons={REASONS[row.kind][r]: row.reasons.count(r) for r in set(row.reasons)},
            notes=row.notes or [],
            title="",
        )
        if row.kind == "place":
            place = await session.get(Place, row.target)
            item.title, item.place_name, item.state = place.name, place.name, place.status
            item.detail = place.address
        elif row.kind == "review":
            review = await session.get(Review, row.target)
            item.place_name = await session.scalar(
                select(Place.name).where(Place.id == review.place_id)
            )
            item.title = review.author_name or "Ẩn danh"
            item.detail, item.rating = review.body, review.rating
            item.photos, item.state = list(review.photos), review.status
        else:
            person = await session.get(User, row.target)
            names = await session.scalars(
                select(func.coalesce(PlaceList.name, PlaceList.kind)).where(
                    PlaceList.user_id == person.id, PlaceList.share_token.is_not(None)
                )
            )
            shared = ", ".join({"want": "Muốn đi", "been": "Đã đi"}.get(n, n) for n in names)
            lines = [person.note, f"Danh sách đang chia sẻ: {shared}" if shared else None]
            item.title, item.detail = person.name, "\n".join(filter(None, lines)) or None
            item.state = "public" if person.public else "private"
        items.append(item)
    return ReportList(items=items, total=total)


@admin.put("/reports", status_code=204)
async def resolve(body: ReportDecision, session: AsyncSession = Depends(get_session)):
    if body.action and (body.status != "done" or body.action not in ACTIONS[body.kind]):
        raise HTTPException(422, "Việc làm kèm không hợp với báo cáo này.")
    column = getattr(Report, f"{body.kind}_id")
    removed: list[str] = []
    changed = await session.execute(
        update(Report)
        .where(column == body.target_id, Report.status == "open")
        .values(status=body.status, resolved_at=func.now())
    )
    if not changed.rowcount:
        raise HTTPException(404, "Không còn báo cáo nào đang mở cho mục này")
    if body.action == "remove_review":
        review = await session.get(Review, body.target_id, with_for_update=True)
        removed, review.photos = list(review.photos), []
        review.status, review.reviewed_at = "rejected", func.now()
    elif body.action in ("close_temp", "close_perm"):
        place = await session.get(Place, body.target_id, with_for_update=True)
        place.status = "closed_temp" if body.action == "close_temp" else "closed_perm"
        place.data_updated_at = func.now()
    elif body.action == "make_private":
        await session.execute(update(User).where(User.id == body.target_id).values(public=False))
        theirs = PlaceList.user_id == body.target_id
        await session.execute(update(PlaceList).where(theirs).values(share_token=None))
    audit.record(
        session,
        f"report_{body.status}",
        body.target_id,
        kind=body.kind,
        reports=changed.rowcount,
        **({"did": body.action} if body.action else {}),
    )
    await session.commit()
    photos.remove(removed)
    return Response(status_code=204)


@admin.get("/actions", response_model=list[AdminActionOut])
async def actions(
    limit: int = Query(50, ge=1, le=200), session: AsyncSession = Depends(get_session)
):
    rows = await session.scalars(select(AdminAction).order_by(AdminAction.id.desc()).limit(limit))
    return [AdminActionOut.model_validate(r, from_attributes=True) for r in rows]
