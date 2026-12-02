"""Bọc nhà cung cấp geocoding sau một lớp riêng (mục 9: tránh phụ thuộc một nhà cung cấp)."""

import logging

import httpx

from app.config import settings

GOONG = "https://rsapi.goong.io"
log = logging.getLogger("appfood.geocoding")


async def _goong(path: str, params: dict) -> dict | None:
    if not settings.goong_api_key:
        return None
    try:
        async with httpx.AsyncClient(base_url=GOONG, timeout=5) as client:
            response = await client.get(path, params={**params, "api_key": settings.goong_api_key})
            response.raise_for_status()
            return response.json()
    except (httpx.HTTPError, ValueError) as error:
        # Không log URL: chứa API key và toạ độ người dùng.
        log.warning("Goong %s lỗi: %s", path, type(error).__name__)
        return None


async def reverse(lat: float, lng: float) -> str | None:
    data = await _goong("/Geocode", {"latlng": f"{lat},{lng}"})
    results = (data or {}).get("results") or []
    return results[0].get("formatted_address") if results else None


async def search_address(query: str, lat: float, lng: float) -> list[dict]:
    data = await _goong(
        "/Place/AutoComplete", {"input": query, "location": f"{lat},{lng}", "limit": 5}
    )
    return [
        {"label": p["description"], "ref": p["place_id"]}
        for p in (data or {}).get("predictions", [])
    ]


async def address_location(ref: str) -> tuple[float, float] | None:
    data = await _goong("/Place/Detail", {"place_id": ref})
    location = ((data or {}).get("result") or {}).get("geometry", {}).get("location")
    return (location["lat"], location["lng"]) if location else None
