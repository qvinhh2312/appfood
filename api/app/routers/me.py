"""Gu của người dùng ẩn danh: ghi nhớ, xem, gợi ý theo gu và xoá.

Mã máy đi trong thân yêu cầu (không nằm trên URL hay log). Máy chủ chỉ lưu mã băm.
"""

import logging
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from redis.asyncio import Redis
from redis.exceptions import RedisError
from sqlalchemy import and_, delete, func, not_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.db import get_session
from app.models import Interaction, Place, PlaceNote, SearchSession, User
from app.routers.chat import get_redis
from app.routers.places import columns, to_out
from app.schemas import (
    Criteria,
    DeviceRequest,
    EventRequest,
    ForgetRequest,
    NoteRequest,
    ProfileOut,
    SuggestOut,
    SuggestRequest,
)
from app.services import identity, limits, recommend
from app.services.opening_hours import week_minute
from app.services.search import search_by_criteria
from app.tags import label_of

router = APIRouter(prefix="/me", tags=["me"])
log = logging.getLogger("appfood.me")

RETENTION = timedelta(days=180)
OPPOSITE = {"save": "hide", "hide": "save"}
KEPT = ("save", "hide")  # thích, không thích
SUGGESTIONS = 10


async def _quota(redis: Redis, request: Request) -> str:
    ip = identity.client_ip(request)
    try:
        over = await limits.take(
            redis, "event", ip, settings.event_daily_limit, settings.event_daily_limit_total
        )
    except RedisError as error:
        log.error("Redis lỗi: %s", type(error).__name__)
        raise HTTPException(503, "Chưa ghi nhớ được, bạn thử lại sau.") from error
    if over:
        raise HTTPException(429, "Hôm nay đã ghi nhớ đủ nhiều, mai mình ghi tiếp nhé.")
    return ip


@router.post("/events", status_code=204)
async def record(
    body: EventRequest,
    request: Request,
    session: AsyncSession = Depends(get_session),
    redis: Redis = Depends(get_redis),
):
    ip = await _quota(redis, request)
    if await session.get(Place, body.place_id) is None:
        raise HTTPException(404, "Không tìm thấy địa điểm")

    user = recommend.user_hash(body.device)
    mine = (Interaction.user_hash == user, Interaction.place_id == body.place_id)
    # Quán người có tài khoản đã lưu hay đánh dấu thì giữ tới khi họ tự xoá.
    kept = and_(Interaction.kind.in_(KEPT), Interaction.user_hash.in_(select(User.device_hash)))
    await session.execute(
        delete(Interaction).where(
            Interaction.updated_at < datetime.now(UTC) - RETENTION, not_(kept)
        )
    )
    if not body.on:
        await session.execute(delete(Interaction).where(*mine, Interaction.kind == body.kind))
    else:
        if body.kind in OPPOSITE:  # thích và không thích loại trừ nhau
            await session.execute(
                delete(Interaction).where(*mine, Interaction.kind == OPPOSITE[body.kind])
            )
        values = {"value": body.value, "net_hash": limits.who(ip), "updated_at": func.now()}
        await session.execute(
            insert(Interaction)
            .values(user_hash=user, place_id=body.place_id, kind=body.kind, **values)
            .on_conflict_do_update(index_elements=["user_hash", "place_id", "kind"], set_=values)
        )
    await session.commit()
    return Response(status_code=204)


async def _places(session: AsyncSession, user: str, kind: str):
    rows = await session.execute(
        select(*columns(week_minute()))
        .join(Interaction, Interaction.place_id == Place.id)
        .where(Interaction.user_hash == user, Interaction.kind == kind)
        .order_by(Interaction.updated_at.desc())
        .limit(100)
    )
    return [to_out(row) for row in rows]


@router.post("/profile", response_model=ProfileOut)
async def profile(body: DeviceRequest, session: AsyncSession = Depends(get_session)):
    user = recommend.user_hash(body.device)
    taste = await recommend.load(session, body.device)
    likes = (
        sorted((t for t, v in taste.profile.items() if v > 0), key=lambda t: -taste.profile[t])
        if taste
        else []
    )
    notes = {
        n.place_id: n.note
        for n in await session.scalars(select(PlaceNote).where(PlaceNote.user_hash == user))
    }
    saved = await _places(session, user, "save")
    when = await session.execute(
        select(Interaction.place_id, Interaction.updated_at).where(
            Interaction.user_hash == user, Interaction.kind == "save"
        )
    )
    saved_at = dict(when.all())
    only_noted = notes.keys() - {p.id for p in saved}
    noted = []
    if only_noted:
        rows = await session.execute(
            select(*columns(week_minute())).where(Place.id.in_(only_noted)).order_by(Place.name)
        )
        noted = [to_out(row) for row in rows]
    return ProfileOut(
        noted=noted,
        notes=notes,
        saved=saved,
        saved_at={p.id: saved_at[p.id] for p in saved},
        hidden=await _places(session, user, "hide"),
        likes=[label_of(t) for t in likes[:6]],
        known=len(taste.liked) if taste else 0,
    )


@router.post("/note", status_code=204)
async def note(
    body: NoteRequest,
    request: Request,
    session: AsyncSession = Depends(get_session),
    redis: Redis = Depends(get_redis),
):
    """Ghi chú riêng cho một quán. Gửi rỗng là xoá."""
    await _quota(redis, request)
    if await session.get(Place, body.place_id) is None:
        raise HTTPException(404, "Không tìm thấy địa điểm")
    user = recommend.user_hash(body.device)
    if not body.note:
        await session.execute(
            delete(PlaceNote).where(
                PlaceNote.user_hash == user, PlaceNote.place_id == body.place_id
            )
        )
    else:
        values = {"note": body.note, "updated_at": func.now()}
        await session.execute(
            insert(PlaceNote)
            .values(user_hash=user, place_id=body.place_id, **values)
            .on_conflict_do_update(index_elements=["user_hash", "place_id"], set_=values)
        )
    await session.commit()
    return Response(status_code=204)


@router.post("/suggest", response_model=SuggestOut)
async def suggest(body: SuggestRequest, session: AsyncSession = Depends(get_session)):
    """Quán mới hợp gu trong vùng. Chỉ đưa quán có lý do theo gu, không lấy quán khác lấp chỗ."""
    taste = await recommend.load(session, body.device)
    if taste is None or not taste.liked:
        return SuggestOut(matches=[], known=0, community=False)
    found = []
    for category in body.categories:
        criteria = Criteria(category=category, required=[], preferred=[], excluded=[])
        result = await search_by_criteria(
            session, body.area, criteria, limit=None, taste=taste, skip=set(taste.liked)
        )
        found += [m for m in result.matches if m.because]
    found.sort(key=lambda m: (-m.score, m.place.distance_m, str(m.place.id)))
    top = found[:SUGGESTIONS]
    community = any(p.key == "community" and p.value for m in top for p in m.breakdown)
    return SuggestOut(matches=top, known=len(taste.liked), community=community)


@router.post("/forget", status_code=204)
async def forget(body: ForgetRequest, session: AsyncSession = Depends(get_session)):
    user = recommend.user_hash(body.device)
    mine = [Interaction.user_hash == user]
    if body.history_only:
        mine.append(Interaction.kind.not_in(KEPT))
    else:
        await session.execute(delete(PlaceNote).where(PlaceNote.user_hash == user))
    await session.execute(delete(Interaction).where(*mine))
    await session.execute(delete(SearchSession).where(SearchSession.actor == user))
    await session.commit()
    return Response(status_code=204)
