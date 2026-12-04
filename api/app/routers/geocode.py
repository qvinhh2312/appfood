"""Tìm địa chỉ qua Goong. Goong tính tiền theo lượt, nên câu hỏi rồi thì nhớ lại, và mỗi mạng
chỉ được hỏi mới một số lần mỗi ngày."""

import json
import logging
from collections.abc import Awaitable, Callable

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from redis.asyncio import Redis
from redis.exceptions import RedisError
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.db import get_session
from app.routers.chat import get_redis
from app.schemas import AddressSuggestion, LatLng, ReverseResult, StartPoint
from app.services import geocoding, identity, landmarks, limits

router = APIRouter(prefix="/geocode", tags=["geocode"])
log = logging.getLogger("appfood.geocode")

CACHE_SECONDS = 24 * 60 * 60


async def _answer(request: Request, redis: Redis, question: str, ask: Callable[[], Awaitable]):
    if not settings.goong_api_key:  # chưa bật thì chẳng có gì để đếm hay nhớ
        return await ask()
    # Tên khoá là bản băm: Redis không giữ toạ độ hay chữ người dùng gõ.
    key = f"geo:{limits.who(question)}"
    try:
        kept = await redis.get(key)
        if kept is not None:
            return json.loads(kept)
        over = await limits.take(
            redis,
            "geocode",
            identity.client_ip(request),
            settings.geocode_daily_limit,
            settings.geocode_daily_limit_total,
        )
    except RedisError as error:  # không đếm được thì không gọi dịch vụ tính tiền
        log.error("Redis lỗi: %s", type(error).__name__)
        raise HTTPException(503, "Tìm địa chỉ tạm thời không dùng được") from error
    if over:
        raise HTTPException(429, "Hôm nay đã hết lượt tìm địa chỉ, bạn ghim trên bản đồ nhé.")
    found = await ask()
    if found:  # rỗng có thể là Goong đang lỗi: không nhớ
        try:
            await redis.set(key, json.dumps(found), ex=CACHE_SECONDS)
        except RedisError as error:
            log.error("Redis lỗi: %s", type(error).__name__)
    return found


@router.get("/reverse", response_model=ReverseResult)
async def reverse(
    request: Request,
    lat: float = Query(ge=-90, le=90),
    lng: float = Query(ge=-180, le=180),
    redis: Redis = Depends(get_redis),
):
    lat, lng = round(lat, 4), round(lng, 4)  # khoảng 11 m
    address = await _answer(
        request, redis, f"reverse:{lat}:{lng}", lambda: geocoding.reverse(lat, lng)
    )
    return ReverseResult(address=address)


@router.get("/search", response_model=list[AddressSuggestion])
async def search(
    request: Request,
    q: str = Query(min_length=2, max_length=100),
    lat: float = Query(21.03, ge=-90, le=90),
    lng: float = Query(105.82, ge=-180, le=180),
    redis: Redis = Depends(get_redis),
):
    q = " ".join(q.split()).lower()
    lat, lng = round(lat, 2), round(lng, 2)  # chỉ để Goong ưu tiên quanh đó
    return await _answer(
        request, redis, f"search:{lat}:{lng}:{q}", lambda: geocoding.search_address(q, lat, lng)
    )


@router.get("/location", response_model=LatLng)
async def location(
    request: Request,
    ref: str = Query(max_length=500),
    redis: Redis = Depends(get_redis),
):
    found = await _answer(
        request, redis, f"location:{ref}", lambda: geocoding.address_location(ref)
    )
    if not found:
        raise HTTPException(404, "Không tìm thấy vị trí")
    return LatLng(lat=found[0], lng=found[1])


@router.get("/spot", response_model=StartPoint)
async def spot(
    request: Request,
    q: str = Query(min_length=2, max_length=120),
    redis: Redis = Depends(get_redis),
    session: AsyncSession = Depends(get_session),
):
    q = " ".join(q.split())

    async def ask():
        found = await landmarks.start_spot(session, q)
        if found is None:
            return None
        place, approximate = found
        return {
            "label": place.label,
            "lat": place.lat,
            "lng": place.lng,
            "approximate": approximate,
        }

    found = await _answer(request, redis, f"spot:{q.lower()}", ask)
    if not found:
        raise HTTPException(404, "Mình chưa tìm ra chỗ này. Thử gõ tên đường hoặc một chỗ quen.")
    return found
