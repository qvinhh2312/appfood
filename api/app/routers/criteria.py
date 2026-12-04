"""Bộ tiêu chí đánh giá theo loại quán (đọc từ database nên sửa được không cần deploy), hồ sơ tiêu
chí của một quán, và so sánh vài quán."""

import uuid
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_session
from app.models import Place, Review
from app.routers.places import columns, to_out
from app.schemas import (
    CompareItem,
    CompareRequest,
    CompareResult,
    CriteriaSet,
    CriterionRef,
    PlaceProfile,
)
from app.services import criteria as taxonomy
from app.services.opening_hours import week_minute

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
    stars = [0] * 5
    bucket = func.ceil(Review.rating)
    for star, count in await session.execute(
        select(bucket, func.count())
        .where(Review.place_id == place.id, Review.status == "approved")
        .group_by(bucket)
    ):
        stars[int(star) - 1] = count
    found = await taxonomy.profile(session, place.id, place.category)
    return PlaceProfile.model_validate({**found, "stars": stars})


@router.post("/compare", response_model=CompareResult)
async def compare(body: CompareRequest, session: AsyncSession = Depends(get_session)):
    """2 đến 3 quán cạnh nhau, đúng thứ tự được chọn. Chỉ số liệu đã có, không chấm hơn thua."""
    rows = await session.execute(
        select(*columns(week_minute())).where(Place.id.in_(body.place_ids))
    )
    found = {row.Place.id: to_out(row) for row in rows}
    if len(found) < len(body.place_ids):
        raise HTTPException(404, "Có quán không còn trong dữ liệu")
    places = [found[i] for i in body.place_ids]
    profiles = await taxonomy.profiles(session, {p.id: p.category for p in places})
    voted = {row["code"] for profile in profiles.values() for row in profile["criteria"]}
    criteria: dict[str, CriterionRef] = {}
    for category in dict.fromkeys(p.category for p in places):
        for row in await taxonomy.current(session, category):
            if row.code in voted:
                criteria.setdefault(
                    row.code, CriterionRef(code=row.code, group=row.group_label, label=row.label)
                )
    return CompareResult(
        places=[CompareItem(place=p, profile=profiles[p.id]) for p in places],
        criteria=list(criteria.values()),
    )
