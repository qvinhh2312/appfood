"""Chỉ đường qua máy chủ Valhalla (mặc định là bản công cộng của FOSSGIS, dữ liệu OSM).

Điểm đi và điểm đến được gửi tới máy chủ đó; không ghi toạ độ vào log. Mở rộng nhiều người dùng
thì phải tự chạy Valhalla và đổi ROUTING_URL (bản công cộng chỉ dành cho dùng nhẹ).
"""

import logging

import httpx

from app.config import settings

log = logging.getLogger("appfood.routing")
COSTING = {"motorbike": "motor_scooter", "walk": "pedestrian", "car": "auto"}


class RoutingError(Exception):
    pass


def decode_polyline(shape: str, precision: int = 6) -> list[list[float]]:
    """Chuỗi polyline của Valhalla ra danh sách [kinh độ, vĩ độ]."""
    points, index, lat, lng = [], 0, 0, 0
    while index < len(shape):
        deltas = []
        for _ in range(2):
            result = shift = 0
            while True:
                byte = ord(shape[index]) - 63
                index += 1
                result |= (byte & 0x1F) << shift
                shift += 5
                if byte < 0x20:
                    break
            deltas.append(~(result >> 1) if result & 1 else result >> 1)
        lat += deltas[0]
        lng += deltas[1]
        points.append([lng / 10**precision, lat / 10**precision])
    return points


def parse_trip(data: dict) -> dict:
    trip = data["trip"]
    leg = trip["legs"][0]
    points = decode_polyline(leg["shape"])
    return {
        "distance_m": round(trip["summary"]["length"] * 1000),
        "duration_s": round(trip["summary"]["time"]),
        "points": points,
        "steps": [
            {
                "text": step["instruction"],
                "distance_m": round(step["length"] * 1000),
                "at": points[step["begin_shape_index"]],
            }
            for step in leg["maneuvers"]
        ],
    }


async def route(start: tuple[float, float], end: tuple[float, float], mode: str) -> dict:
    body = {
        "locations": [{"lat": lat, "lon": lng} for lat, lng in (start, end)],
        "costing": COSTING[mode],
        "language": "vi-VN",
    }
    try:
        async with httpx.AsyncClient(timeout=15, headers={"User-Agent": "appfood-dev"}) as client:
            response = await client.post(f"{settings.routing_url.rstrip('/')}/route", json=body)
        if response.status_code == 400:
            raise RoutingError("Không tìm được đường giữa hai điểm này.")
        response.raise_for_status()
        return parse_trip(response.json())
    except (httpx.HTTPError, ValueError, KeyError, IndexError) as error:
        log.warning("Chỉ đường lỗi: %s", type(error).__name__)
        raise RoutingError("Máy chủ chỉ đường đang bận, bạn thử lại sau ít phút.") from error
