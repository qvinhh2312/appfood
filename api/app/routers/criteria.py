"""Bộ tiêu chí đánh giá theo loại quán, đọc từ database nên sửa được không cần deploy."""

from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_session
from app.models import ReviewCriterion
from app.schemas import CriteriaSet

router = APIRouter(tags=["reviews"])

# "Không để ý" khác "Không tốt": không ai nhắc wifi không có nghĩa wifi kém.
CHOICES = [
    {"key": "good", "label": "Tốt"},
    {"key": "bad", "label": "Không tốt"},
    {"key": "skip", "label": "Không để ý"},
]


@router.get("/review-criteria", response_model=CriteriaSet)
async def review_criteria(
    category: Literal["restaurant", "cafe"], session: AsyncSession = Depends(get_session)
):
    of = ReviewCriterion
    latest = select(func.max(of.version)).where(of.category == category, of.active)
    rows = list(
        await session.scalars(
            select(of)
            .where(of.category == category, of.active, of.version == latest.scalar_subquery())
            .order_by(of.position, of.code)
        )
    )
    if not rows:
        raise HTTPException(404, "Chưa có bộ tiêu chí cho loại quán này")
    return CriteriaSet.model_validate(
        {
            "category": category,
            "version": rows[0].version,
            "choices": CHOICES,
            "criteria": [
                {"code": r.code, "group": r.group_label, "label": r.label, "hint": r.hint}
                for r in rows
            ],
        }
    )
