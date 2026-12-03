"""Giới hạn số tin nhắn mỗi ngày bằng Redis. IP chỉ dùng ở dạng băm, tự hết hạn."""

import hashlib
import hmac
import secrets
from datetime import datetime

from redis.asyncio import Redis

from app.config import settings
from app.services.opening_hours import VN_TZ

# Không đặt IP_HASH_SECRET thì dùng khoá ngẫu nhiên: bộ đếm theo người reset khi khởi động lại.
_SECRET = (settings.ip_hash_secret or secrets.token_hex(32)).encode()
TTL_SECONDS = 2 * 24 * 60 * 60


def create_redis() -> Redis:
    return Redis.from_url(settings.redis_url, socket_timeout=2, socket_connect_timeout=2)


async def _increment(redis: Redis, key: str) -> int:
    async with redis.pipeline(transaction=True) as pipe:
        pipe.incr(key)
        pipe.expire(key, TTL_SECONDS)
        count, _ = await pipe.execute()
    return count


async def take_link_quota(redis: Redis, ip: str) -> str | None:
    """Chặn gửi link hàng loạt."""
    day = datetime.now(VN_TZ).date().isoformat()
    if await _increment(redis, f"link:{day}:{_who(ip)}") > settings.link_daily_limit:
        return f"Mỗi ngày chỉ gửi được {settings.link_daily_limit} link."
    if await _increment(redis, f"link:{day}:total") > settings.link_daily_limit_total:
        return "Hôm nay đã nhận đủ link, bạn gửi lại vào ngày mai nhé."
    return None


def _who(ip: str) -> str:
    return hmac.new(_SECRET, ip.encode(), hashlib.sha256).hexdigest()[:32]


def who(ip: str) -> str:
    """Mã băm của IP, dùng để nhận ra cùng một người mà không lưu IP."""
    return _who(ip)


async def take(redis: Redis, kind: str, ip: str, per_person: int, total: int) -> str | None:
    """Trừ một lượt của một loại việc. Trả về "person" hoặc "total" nếu đã hết."""
    day = datetime.now(VN_TZ).date().isoformat()
    if await _increment(redis, f"{kind}:{day}:{_who(ip)}") > per_person:
        return "person"
    if await _increment(redis, f"{kind}:{day}:total") > total:
        return "total"
    return None


async def take_chat_quota(redis: Redis, ip: str) -> str | None:
    """Trừ một lượt. Trả về lý do nếu đã hết lượt."""
    day = datetime.now(VN_TZ).date().isoformat()
    if await _increment(redis, f"chat:{day}:{_who(ip)}") > settings.chat_daily_limit:
        return f"Bạn đã dùng hết {settings.chat_daily_limit} tin nhắn hôm nay."
    if await _increment(redis, f"chat:{day}:total") > settings.chat_daily_limit_total:
        return "Trợ lý đã hết lượt trong hôm nay, bạn dùng bảng tiêu chí nhé."
    return None
