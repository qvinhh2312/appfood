from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_session
from app.schemas import RankedResult, SearchRequest, TextSearchRequest, TextSearchResult
from app.services import recommend, textsearch
from app.services.search import search_by_criteria

router = APIRouter(prefix="/search", tags=["search"])


@router.post("/criteria", response_model=RankedResult)
async def by_criteria(body: SearchRequest, session: AsyncSession = Depends(get_session)):
    """Nút "Tìm" của bảng tick: không qua LLM. Dùng POST để toạ độ không nằm trên URL."""
    taste = await recommend.load(session, body.device)
    return await search_by_criteria(session, body.area, body.criteria, taste=taste)


@router.post("", response_model=TextSearchResult)
async def by_text(body: TextSearchRequest, session: AsyncSession = Depends(get_session)):
    """Ô tìm: hiểu vị trí, tiêu chí, giá, giờ trong câu gõ; không qua LLM."""
    taste = await recommend.load(session, body.device)
    return await textsearch.search(session, body, taste)
