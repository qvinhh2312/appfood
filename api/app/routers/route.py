import logging

from fastapi import APIRouter, Depends, HTTPException, Request
from redis.asyncio import Redis
from redis.exceptions import RedisError

from app.config import settings
from app.routers.chat import get_redis
from app.schemas import RouteOut, RouteRequest
from app.services import limits, routing

router = APIRouter(tags=["route"])
log = logging.getLogger("appfood.route")
MAX_DEGREES = 0.5  # khoảng 55 km; xa hơn là ngoài phạm vi của app


@router.post("/route", response_model=RouteOut)
async def find_route(body: RouteRequest, request: Request, redis: Redis = Depends(get_redis)):
    """Toạ độ nằm trong thân yêu cầu để không lọt vào log URL."""
    if not settings.routing_url:
        raise HTTPException(503, "Chỉ đường chưa bật")
    start, end = body.start, body.end
    if abs(start.lat - end.lat) > MAX_DEGREES or abs(start.lng - end.lng) > MAX_DEGREES:
        raise HTTPException(422, "Bạn đang ở quá xa quán này để chỉ đường trong app.")
    try:
        reason = await limits.take(
            redis,
            "route",
            request.client.host if request.client else "unknown",
            settings.route_daily_limit,
            settings.route_daily_limit_total,
        )
    except RedisError as error:
        log.error("Redis lỗi: %s", type(error).__name__)
        raise HTTPException(503, "Chỉ đường tạm thời không dùng được") from error
    if reason:
        raise HTTPException(429, "Hôm nay đã hết lượt chỉ đường, bạn thử lại vào ngày mai.")
    try:
        return await routing.route((start.lat, start.lng), (end.lat, end.lng), body.mode)
    except routing.RoutingError as error:
        raise HTTPException(502, str(error)) from error
