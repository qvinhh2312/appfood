"""Bộ tiêu chí đánh giá theo loại quán (đọc từ database nên sửa được không cần deploy), và hồ sơ
tiêu chí của một quán."""

import uuid
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_session
from app.models import Place
from app.schemas import CriteriaSet, PlaceProfile
from app.services import criteria as taxonomy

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
    rows = await taxonomy.current(session, category)
    if not rows:
        raise HTTPException(404, "Chưa có bộ tiêu chí cho loại quán này")
    return CriteriaSet.model_validate(
        {
            "category": category,
            "version": rows[0].version,
            "choices": CHOICES,
            "criteria": [
                {
                    "code": r.code,
                    "group": r.group_label,
                    "label": r.label,
                    "hint": r.hint,
                    "tag": r.tag,
                }
                for r in rows
            ],
        }
    )


@router.get("/places/{place_id}/profile", response_model=PlaceProfile)
async def place_profile(place_id: uuid.UUID, session: AsyncSession = Depends(get_session)):
    place = await session.get(Place, place_id)
    if place is None:
        raise HTTPException(404, "Không tìm thấy địa điểm")
    return PlaceProfile.model_validate(await taxonomy.profile(session, place.id, place.category))
