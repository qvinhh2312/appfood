import time
import uuid

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from redis.asyncio import Redis
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_session
from app.models import SearchEvent
from app.routers.chat import get_redis
from app.routers.me import _quota
from app.schemas import (
    RankedResult,
    SearchHit,
    SearchRequest,
    TextSearchRequest,
    TextSearchResult,
)
from app.services import ranking, recommend, searchlog, textsearch
from app.services.search import search_by_criteria

router = APIRouter(prefix="/search", tags=["search"])


def _since(start: float) -> int:
    return round((time.perf_counter() - start) * 1000)


@router.post("/criteria", response_model=RankedResult)
async def by_criteria(body: SearchRequest, session: AsyncSession = Depends(get_session)):
    """Nút "Tìm" của bảng tick: không qua LLM. Dùng POST để toạ độ không nằm trên URL."""
    start = time.perf_counter()
    taste = await recommend.load(session, body.device, body.personal)
    result = await search_by_criteria(session, body.area, body.criteria, taste=taste)
    result.search_id = await searchlog.ranked(
        "criteria", result, body.area, body.device, _since(start)
    )
    return result


@router.post("", response_model=TextSearchResult)
async def by_text(body: TextSearchRequest, session: AsyncSession = Depends(get_session)):
    """Ô tìm: hiểu vị trí, tiêu chí, giá, giờ trong câu gõ; không qua LLM."""
    start = time.perf_counter()
    taste = await recommend.load(session, body.device, body.personal)
    result = await textsearch.search(session, body, taste)
    area = body.area
    if result.center:  # câu gõ nói một chỗ khác
        area = area.model_copy(update={"lat": result.center.lat, "lng": result.center.lng})
    result.search_id = await searchlog.record(
        "box",
        device=body.device,
        area=area,
        total=result.total,
        shown=[(p.id, None, result.why.get(str(p.id))) for p in result.places],
        version=ranking.VERSION if result.why else "text_v1",
        query=body.q,
        filters={
            "understood": result.understood,
            "category": [c.value for c in body.category],
            "open_now": body.open_now,
        },
        took_ms=_since(start),
        replaces=body.replaces,
    )
    return result


@router.post("/{search_id}/events", status_code=204)
async def hit(
    search_id: uuid.UUID,
    body: SearchHit,
    request: Request,
    session: AsyncSession = Depends(get_session),
    redis: Redis = Depends(get_redis),
):
    """Người tìm chạm vào một kết quả. Mã lượt tìm là ngẫu nhiên, không cần định danh người."""
    await _quota(redis, request)
    try:
        await session.execute(
            insert(SearchEvent)
            .values(session_id=search_id, **body.model_dump())
            .on_conflict_do_nothing()
        )
        await session.commit()
    except IntegrityError as error:  # lượt tìm đã quá hạn hoặc quán không còn
        raise HTTPException(404, "Không còn lượt tìm này") from error
    return Response(status_code=204)
