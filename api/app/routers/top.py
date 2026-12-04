"""Bảng xếp hạng quán được quan tâm nhiều.

Lượt mở xem và hỏi đường chỉ đếm gộp theo quán và ngày, không gắn với ai. Mỗi mạng một lượt cho
một quán mỗi ngày (khoá Redis là mã băm của IP, tự hết hạn) để không ai tự bơm quán lên.
"""

import logging
import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from redis.asyncio import Redis
from redis.exceptions import RedisError
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_session
from app.models import Place, PlaceCount
from app.routers.chat import get_redis
from app.schemas import Area, BestOut, Hit, TopOut
from app.services import identity, limits
from app.services import top as top_rules
from app.services.opening_hours import VN_TZ
from app.services.top import BEST_DAYS, MIN_GOOD, PERIODS, Group, Period, honored, ranking

router = APIRouter(tags=["top"])
log = logging.getLogger("appfood.top")

HITS_PER_DAY = 300
HITS_PER_DAY_TOTAL = 100_000


@router.post("/places/{place_id}/hit", status_code=204)
async def hit(
    place_id: uuid.UUID,
    body: Hit,
    request: Request,
    session: AsyncSession = Depends(get_session),
    redis: Redis = Depends(get_redis),
):
    ip = identity.client_ip(request)
    day = datetime.now(VN_TZ).date()
    if await session.get(Place, place_id) is None:
        raise HTTPException(404, "Không tìm thấy địa điểm")
    try:
        if await limits.take(redis, "hits", ip, HITS_PER_DAY, HITS_PER_DAY_TOTAL):
            return Response(status_code=204)
        key = f"hit:{day}:{body.kind}:{place_id}:{limits.who(ip)}"
        first = await redis.set(key, 1, nx=True, ex=limits.TTL_SECONDS)
    except RedisError as error:  # không chặn trùng được thì không đếm
        log.error("Redis lỗi: %s", type(error).__name__)
        return Response(status_code=204)
    if first:
        column = "views" if body.kind == "view" else "directions"
        await session.execute(
            insert(PlaceCount)
            .values(place_id=place_id, day=day, **{column: 1})
            .on_conflict_do_update(
                index_elements=["place_id", "day"],
                set_={column: getattr(PlaceCount, column) + 1},
            )
        )
        await session.commit()
    return Response(status_code=204)


def scope(
    lat: float | None = Query(None, ge=-90, le=90),
    lng: float | None = Query(None, ge=-180, le=180),
    radius_m: int = Query(2000, ge=200, le=10_000),
) -> Area | None:
    """Không gửi toạ độ nghĩa là cả Hà Nội."""
    if lat is None and lng is None:
        return None
    if lat is None or lng is None:
        raise HTTPException(422, "Cần đủ cả lat và lng")
    return Area(lat=lat, lng=lng, radius_m=radius_m)


@router.get("/top", response_model=TopOut)
async def top(
    group: Group = "cafe",
    period: Period = "month",
    area: Area | None = Depends(scope),
    session: AsyncSession = Depends(get_session),
):
    days = PERIODS[period]
    return TopOut(
        days=days,
        min_score=top_rules.MIN_SCORE,
        entries=await ranking(session, group, days, area),
    )


@router.get("/top/best", response_model=BestOut)
async def best(area: Area | None = Depends(scope), session: AsyncSession = Depends(get_session)):
    return BestOut(days=BEST_DAYS, min_good=MIN_GOOD, entries=await honored(session, area))
