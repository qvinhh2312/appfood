"""Xử lý link TikTok và Facebook do người dùng gửi.

Không tải trang bài đăng. Chỉ gọi hai địa chỉ cố định của TikTok: oEmbed công khai, và link
rút gọn (đọc đích chuyển hướng, không đi theo).
"""

import logging
import re
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from urllib.parse import parse_qsl, urlencode, urlsplit

import httpx

log = logging.getLogger("appfood.social")

TIKTOK_HOSTS = {"tiktok.com", "www.tiktok.com", "m.tiktok.com"}
TIKTOK_SHORT_HOSTS = {"vt.tiktok.com", "vm.tiktok.com"}
FACEBOOK_HOSTS = {"facebook.com", "www.facebook.com", "m.facebook.com", "web.facebook.com"}
FACEBOOK_PARAMS = {"story_fbid", "id", "v", "fbid"}
_TIKTOK_POST = re.compile(r"^/@([\w.\-]{1,32})/(video|photo)/(\d{15,22})/?$")
_SHORT_CODE = re.compile(r"^/(?:t/)?([A-Za-z0-9]{5,20})/?$")


@dataclass
class Link:
    platform: str
    url: str
    author: str | None = None
    posted_at: datetime | None = None
    short: bool = False


def tiktok_posted_at(video_id: int, now: datetime | None = None) -> datetime | None:
    """32 bit cao của mã video TikTok là thời điểm đăng (quy ước không được TikTok cam kết)."""
    now = now or datetime.now(UTC)
    try:
        posted = datetime.fromtimestamp(video_id >> 32, UTC)
    except (OverflowError, OSError, ValueError):
        return None
    return posted if datetime(2016, 1, 1, tzinfo=UTC) <= posted <= now + timedelta(days=1) else None


def parse(url: str) -> Link | None:
    """Chuẩn hoá link (bỏ tham số theo dõi). None nếu không phải bài TikTok hoặc Facebook."""
    try:
        parts = urlsplit(url.strip())
        if parts.scheme not in ("http", "https") or parts.username or parts.port:
            return None
    except ValueError:
        return None
    host, path = (parts.hostname or "").lower(), parts.path

    if host in TIKTOK_HOSTS and (post := _TIKTOK_POST.match(path)):
        handle, kind, video_id = post.groups()
        return Link(
            "tiktok",
            f"https://www.tiktok.com/@{handle}/{kind}/{video_id}",
            author=f"@{handle}",
            posted_at=tiktok_posted_at(int(video_id)),
        )
    short = host in TIKTOK_SHORT_HOSTS or (host in TIKTOK_HOSTS and path.startswith("/t/"))
    if short and (code := _SHORT_CODE.match(path)):
        prefix = "https://www.tiktok.com/t/" if host in TIKTOK_HOSTS else f"https://{host}/"
        return Link("tiktok", f"{prefix}{code[1]}/", short=True)
    if host == "fb.watch" and path.strip("/"):
        return Link("facebook", f"https://fb.watch/{path.strip('/')}/")
    if host in FACEBOOK_HOSTS and path.strip("/"):
        query = urlencode([(k, v) for k, v in parse_qsl(parts.query) if k in FACEBOOK_PARAMS])
        clean = f"https://www.facebook.com/{path.strip('/')}"
        return Link("facebook", f"{clean}?{query}" if query else clean)
    return None


def _client() -> httpx.AsyncClient:
    return httpx.AsyncClient(timeout=5, follow_redirects=False)


async def resolve(link: Link) -> Link:
    """Đổi link rút gọn thành link đầy đủ. Không được thì giữ nguyên."""
    if not link.short:
        return link
    try:
        async with _client() as client:
            response = await client.head(link.url)
    except httpx.HTTPError as error:
        log.warning("Không mở được link rút gọn: %s", type(error).__name__)
        return link
    target = parse(response.headers.get("location", ""))
    return target if target and target.platform == "tiktok" and not target.short else link


async def tiktok_caption(url: str) -> str | None:
    """Caption từ oEmbed, nếu TikTok có trả (không phải lúc nào cũng có)."""
    try:
        async with _client() as client:
            response = await client.get("https://www.tiktok.com/oembed", params={"url": url})
            response.raise_for_status()
            title = response.json().get("title")
    except (httpx.HTTPError, ValueError, AttributeError) as error:
        log.warning("TikTok oEmbed lỗi: %s", type(error).__name__)
        return None
    return title.strip()[:4000] or None if isinstance(title, str) else None
