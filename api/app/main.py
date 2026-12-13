import logging
import re
import time

from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from redis.asyncio import Redis
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.db import get_session
from app.routers import (
    account,
    admin,
    chat,
    criteria,
    geocode,
    links,
    lists,
    me,
    places,
    reports,
    reviews,
    route,
    search,
    social,
    suggestions,
    top,
)
from app.routers.chat import get_redis
from app.services import photos
from app.tags import CATALOG

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s %(message)s")
# httpx log cả URL (có API key và toạ độ), nên chỉ giữ cảnh báo.
logging.getLogger("httpx").setLevel(logging.WARNING)
log = logging.getLogger("appfood")

# Tài liệu API chỉ mở trên máy phát triển.
HIDDEN = {"docs_url": None, "redoc_url": None, "openapi_url": None}
app = FastAPI(
    title="appfood API", version="0.1.0", **(HIDDEN if settings.app_env == "production" else {})
)
MAX_UPLOAD = reviews.MAX_PHOTOS * photos.MAX_BYTES + 100_000


@app.middleware("http")
async def upload_limit(request: Request, call_next):
    """Chặn tải lên quá lớn trước khi đọc thân yêu cầu."""
    if request.method == "POST" and request.url.path.endswith("/reviews"):
        length = request.headers.get("content-length", "")
        if not length.isdigit() or int(length) > MAX_UPLOAD:
            return JSONResponse({"detail": "Ảnh gửi lên quá lớn."}, status_code=413)
    return await call_next(request)


# Thêm sau cùng để lời từ chối ở trên vẫn có tiêu đề CORS.
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in settings.cors_origins.split(",") if o.strip()],
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.middleware("http")
async def access_log(request: Request, call_next):
    """Thay access log của uvicorn: chỉ giữ toạ độ làm tròn khoảng 1 km (mục 17)."""
    started = time.perf_counter()
    response = await call_next(request)
    area = ""
    try:
        params = request.query_params
        area = f" area={float(params['lat']):.2f},{float(params['lng']):.2f}"
    except (KeyError, ValueError):
        pass
    # Mã cuộc trò chuyện là khoá truy cập, không ghi vào log.
    path = re.sub(r"^(/chat|/account/conversations)/[0-9a-fA-F-]{36}", r"\1/{id}", request.url.path)
    log.info(
        "%s %s %s %.0fms%s",
        request.method,
        path,
        response.status_code,
        (time.perf_counter() - started) * 1000,
        area,
    )
    return response


app.include_router(account.router)
app.include_router(places.router)
app.include_router(geocode.router)
app.include_router(admin.router)
app.include_router(search.router)
app.include_router(chat.router)
app.include_router(links.router)
app.include_router(links.admin)
app.include_router(reviews.router)
app.include_router(reviews.admin)
app.include_router(route.router)
app.include_router(me.router)
app.include_router(top.router)
app.include_router(social.router)
app.include_router(reports.router)
app.include_router(reports.admin)
app.include_router(lists.router)
app.include_router(criteria.router)
app.include_router(suggestions.router)
app.include_router(suggestions.admin)


@app.get("/tags")
async def tags():
    return CATALOG


@app.get("/health")
async def health():
    """Tiến trình còn sống."""
    return {"status": "ok"}


@app.get("/health/ready")
async def ready(session: AsyncSession = Depends(get_session), redis: Redis = Depends(get_redis)):
    """Phục vụ được thật: hỏi được database và Redis."""
    try:
        await session.execute(text("select 1"))
        await redis.ping()
    except Exception as error:  # lỗi nào cũng là chưa sẵn sàng
        log.error("Chưa sẵn sàng: %s", type(error).__name__)
        return JSONResponse({"status": "unavailable"}, status_code=503)
    return {"status": "ok"}
