import logging
import re
import time

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.routers import admin, chat, geocode, links, places, search
from app.tags import CATALOG

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s %(message)s")
# httpx log cả URL (có API key và toạ độ), nên chỉ giữ cảnh báo.
logging.getLogger("httpx").setLevel(logging.WARNING)
log = logging.getLogger("appfood")

app = FastAPI(title="appfood API", version="0.1.0")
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
    path = re.sub(r"^/chat/[0-9a-fA-F-]{36}", "/chat/{id}", request.url.path)
    log.info(
        "%s %s %s %.0fms%s",
        request.method,
        path,
        response.status_code,
        (time.perf_counter() - started) * 1000,
        area,
    )
    return response


app.include_router(places.router)
app.include_router(geocode.router)
app.include_router(admin.router)
app.include_router(search.router)
app.include_router(chat.router)
app.include_router(links.router)
app.include_router(links.admin)


@app.get("/tags")
async def tags():
    return CATALOG


@app.get("/health")
async def health():
    return {"status": "ok"}
