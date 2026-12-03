"""Gửi và duyệt link TikTok, Facebook. Ai cũng gửi được; chỉ người quản trị đăng lên."""

import logging
import uuid

import anthropic
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from redis.asyncio import Redis
from redis.exceptions import RedisError
from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_session
from app.models import Mention, Place, SocialLink
from app.routers.admin import FOOD, require_admin
from app.routers.chat import get_client, get_redis
from app.schemas import (
    AnalyzeRequest,
    Candidate,
    LinkList,
    LinkMention,
    LinkOut,
    LinkReview,
    LinkStatus,
    LinkSubmit,
    Suggested,
)
from app.services import limits, social
from app.services.extract import ExtractError, extract_places
from app.tags import allowed_tags

router = APIRouter(tags=["links"])
admin = APIRouter(prefix="/admin/links", tags=["admin"], dependencies=[Depends(require_admin)])
log = logging.getLogger("appfood.links")

BAD_LINK = "Chỉ nhận link bài đăng TikTok hoặc Facebook (https://...)"


async def _store(session: AsyncSession, url: str, submitted_by: str) -> SocialLink:
    """Lưu link nếu chưa có, trả về bản ghi hiện hành."""
    link = social.parse(url)
    if link is None:
        raise HTTPException(422, BAD_LINK)
    link = await social.resolve(link)
    await session.execute(
        insert(SocialLink)
        .values(
            platform=link.platform,
            url=link.url,
            author=link.author,
            posted_at=link.posted_at,
            submitted_by=submitted_by,
        )
        .on_conflict_do_nothing(index_elements=["url"])
    )
    await session.commit()
    return await session.scalar(select(SocialLink).where(SocialLink.url == link.url))


@router.post("/links", status_code=202)
async def submit(
    body: LinkSubmit,
    request: Request,
    session: AsyncSession = Depends(get_session),
    redis: Redis = Depends(get_redis),
):
    if social.parse(body.url) is None:
        raise HTTPException(422, BAD_LINK)
    try:
        reason = await limits.take_link_quota(
            redis, request.client.host if request.client else "unknown"
        )
    except RedisError as error:
        log.error("Redis lỗi: %s", type(error).__name__)
        raise HTTPException(503, "Tạm thời không nhận được link") from error
    if reason:
        raise HTTPException(429, reason)
    await _store(session, body.url, "public")
    return {"ok": True}  # không tiết lộ link đã có hay chưa, đã duyệt hay bị từ chối


async def _out(session: AsyncSession, links: list[SocialLink]) -> list[LinkOut]:
    rows = await session.execute(
        select(Mention, Place.name, Place.category)
        .join(Place, Place.id == Mention.place_id)
        .where(Mention.link_id.in_([link.id for link in links]))
        .order_by(Place.name)
    )
    mentions: dict[uuid.UUID, list[LinkMention]] = {}
    for mention, name, category in rows:
        mentions.setdefault(mention.link_id, []).append(
            LinkMention(
                place_id=mention.place_id,
                purposes=mention.purposes,
                place_name=name,
                category=category,
            )
        )
    return [
        LinkOut.model_validate(
            {c.name: getattr(link, c.name) for c in SocialLink.__table__.columns}
            | {"mentions": mentions.get(link.id, [])}
        )
        for link in links
    ]


async def _get(session: AsyncSession, link_id: uuid.UUID, lock: bool = False) -> SocialLink:
    link = await session.get(SocialLink, link_id, with_for_update=lock)
    if link is None:
        raise HTTPException(404, "Không tìm thấy link")
    return link


@admin.get("", response_model=LinkList)
async def list_links(
    status: LinkStatus = "pending",
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    session: AsyncSession = Depends(get_session),
):
    total = await session.scalar(
        select(func.count()).select_from(SocialLink).where(SocialLink.status == status)
    )
    order = SocialLink.created_at if status == "pending" else SocialLink.reviewed_at.desc()
    links = await session.scalars(
        select(SocialLink)
        .where(SocialLink.status == status)
        .order_by(order, SocialLink.id)
        .offset(offset)
        .limit(limit)
    )
    return LinkList(links=await _out(session, list(links)), total=total)


@admin.post("", response_model=LinkOut)
async def add_link(body: LinkSubmit, session: AsyncSession = Depends(get_session)):
    link = await _store(session, body.url, "admin")
    if link.platform == "tiktok" and not link.caption:
        link.caption = await social.tiktok_caption(link.url)
        await session.commit()
        await session.refresh(link)
    return (await _out(session, [link]))[0]


async def _candidates(session: AsyncSession, name: str, area: str | None) -> list[Candidate]:
    wanted, found = func.lower(func.unaccent(name)), func.lower(func.unaccent(Place.name))
    close = func.word_similarity(wanted, found)
    order = [(func.similarity(wanted, found) + close).desc()]
    if area:
        address = func.lower(func.unaccent(func.coalesce(Place.address, "")))
        order.append(func.word_similarity(func.lower(func.unaccent(area)), address).desc())
    rows = await session.scalars(
        select(Place)
        .where(Place.category.in_(FOOD), Place.status == "open", close >= 0.5)
        .order_by(*order, Place.id)
        .limit(5)
    )
    return [Candidate(id=p.id, name=p.name, category=p.category, address=p.address) for p in rows]


@admin.post("/{link_id}/analyze", response_model=list[Suggested])
async def analyze(
    link_id: uuid.UUID,
    body: AnalyzeRequest,
    session: AsyncSession = Depends(get_session),
    client: anthropic.AsyncAnthropic = Depends(get_client),
):
    link = await _get(session, link_id)
    link.caption = body.caption
    await session.commit()
    try:
        places = await extract_places(client, body.caption)
    except ExtractError as error:
        raise HTTPException(502, str(error)) from error
    except anthropic.APIError as error:
        log.error("Claude API lỗi khi phân tích caption: %s", type(error).__name__)
        raise HTTPException(502, "Không gọi được trợ lý, bạn chọn quán bằng tay nhé.") from error
    return [
        Suggested(**p.model_dump(), candidates=await _candidates(session, p.name, p.area))
        for p in places
    ]


@admin.put("/{link_id}", response_model=LinkOut)
async def review(
    link_id: uuid.UUID, body: LinkReview, session: AsyncSession = Depends(get_session)
):
    """Duyệt (thay toàn bộ danh sách quán của link) hoặc từ chối."""
    link = await _get(session, link_id, lock=True)
    approved = body.status == "approved"
    if approved and not body.mentions:
        raise HTTPException(422, "Chọn ít nhất một quán trước khi duyệt")
    chosen = {m.place_id: m for m in body.mentions} if approved else {}
    categories = dict(
        (
            await session.execute(
                select(Place.id, Place.category).where(Place.id.in_(list(chosen)))
            )
        ).all()
    )
    for place_id, mention in chosen.items():
        if place_id not in categories:
            raise HTTPException(422, "Có quán không còn trong dữ liệu")
        if unknown := set(mention.purposes) - allowed_tags(categories[place_id]):
            raise HTTPException(422, f"Tag không dùng cho quán này: {', '.join(sorted(unknown))}")
    await session.execute(delete(Mention).where(Mention.link_id == link.id))
    session.add_all(
        Mention(link_id=link.id, place_id=i, purposes=sorted(set(m.purposes)))
        for i, m in chosen.items()
    )
    link.status = body.status
    link.reviewed_at = func.now()
    if body.caption is not None:
        link.caption = body.caption or None
    await session.commit()
    await session.refresh(link)
    return (await _out(session, [link]))[0]
