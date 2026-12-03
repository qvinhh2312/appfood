from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_session
from app.schemas import RankedResult, SearchRequest
from app.services import recommend
from app.services.search import search_by_criteria

router = APIRouter(prefix="/search", tags=["search"])


@router.post("/criteria", response_model=RankedResult)
async def by_criteria(body: SearchRequest, session: AsyncSession = Depends(get_session)):
    """Nút "Tìm" của bảng tick: không qua LLM. Dùng POST để toạ độ không nằm trên URL."""
    taste = await recommend.load(session, body.device)
    return await search_by_criteria(session, body.area, body.criteria, taste=taste)
