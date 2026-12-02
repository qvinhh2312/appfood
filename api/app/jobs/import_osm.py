"""Nhập địa điểm từ OpenStreetMap (giấy phép ODbL, phải ghi nguồn).

python -m app.jobs.import_osm                    # cả 3 khu vực
python -m app.jobs.import_osm --area cau-giay
"""

import argparse
import asyncio
import sys
import time

import httpx
from sqlalchemy import case, func
from sqlalchemy.dialects.postgresql import insert

from app.areas import AREAS
from app.db import SessionLocal, engine
from app.models import Place
from app.services.opening_hours import parse_opening_hours, to_multirange

OVERPASS = "https://overpass-api.de/api/interpreter"
USER_AGENT = "appfood-import/0.1"

# Cố ý không nhập bar, pub, nightlife (mục 9: giới hạn tuổi).
AMENITY = {
    "restaurant": "restaurant",
    "fast_food": "restaurant",
    "food_court": "restaurant",
    "cafe": "cafe",
    "fuel": "fuel",
    "pharmacy": "pharmacy",
}


def build_query(bbox: tuple[float, float, float, float]) -> str:
    box = ",".join(map(str, bbox))
    return (
        "[out:json][timeout:90];("
        f'nwr["amenity"~"^({"|".join(AMENITY)})$"]({box});'
        f'nwr["shop"="convenience"]({box});'
        ");out center tags;"
    )


def to_row(element: dict) -> dict | None:
    tags = element.get("tags", {})
    category = AMENITY.get(tags.get("amenity"))
    if category is None and tags.get("shop") == "convenience":
        category = "convenience"
    name = tags.get("name:vi") or tags.get("name") or tags.get("brand")
    position = element.get("center") or element
    if not category or not name or "lat" not in position:
        return None

    raw_hours = tags.get("opening_hours")
    intervals = parse_opening_hours(raw_hours)
    street = " ".join(filter(None, [tags.get("addr:housenumber"), tags.get("addr:street")]))
    address = tags.get("addr:full") or ", ".join(
        filter(None, [street, tags.get("addr:subdistrict"), tags.get("addr:district")])
    )
    cuisine = [c.strip() for c in tags.get("cuisine", "").split(";") if c.strip()]
    return {
        "source": "osm",
        "source_id": f"{element['type']}/{element['id']}",
        "name": name,
        "category": category,
        "sub_tags": cuisine,
        "geom": f"SRID=4326;POINT({position['lon']} {position['lat']})",
        "address": address or None,
        "opening_hours": {"raw": raw_hours} if raw_hours else None,
        "open_minutes": to_multirange(intervals),
    }


def fetch(bbox) -> list[dict]:
    for attempt in range(3):
        response = httpx.post(
            OVERPASS,
            data={"data": build_query(bbox)},
            headers={"User-Agent": USER_AGENT},
            timeout=120,
        )
        if response.status_code not in (429, 502, 503, 504) or attempt == 2:
            break
        time.sleep(30 * (attempt + 1))  # máy chủ công cộng đang bận
    response.raise_for_status()
    data = response.json()
    if "remark" in data:  # Overpass trả 200 kèm lỗi và dữ liệu thiếu
        raise RuntimeError(f"Overpass: {data['remark']}")
    return data["elements"]


# Cột được cập nhật -> tên trong edited_fields khoá cột đó.
UPDATED = {
    "name": "name",
    "category": "category",
    "sub_tags": "sub_tags",
    "geom": "geom",
    "address": "address",
    "opening_hours": "opening_hours",
    "open_minutes": "opening_hours",
}


async def save(rows: list[dict]) -> None:
    async with SessionLocal() as session:
        for start in range(0, len(rows), 500):
            statement = insert(Place).values(rows[start : start + 500])
            changes = {
                column: case(
                    (Place.edited_fields.contains([lock]), getattr(Place, column)),
                    else_=statement.excluded[column],
                )
                for column, lock in UPDATED.items()
            }
            # Quán đã kiểm tra tay: ngày cập nhật là ngày người kiểm tra, không phải ngày đồng bộ.
            changes["data_updated_at"] = case(
                (Place.verified_at.is_not(None), Place.data_updated_at), else_=func.now()
            )
            # Không đụng status và trust_score: do báo sai và kiểm duyệt quản lý.
            await session.execute(
                statement.on_conflict_do_update(
                    index_elements=["source", "source_id"], set_=changes
                )
            )
        await session.commit()


async def main(areas: list[str]) -> None:
    rows: dict[str, dict] = {}  # các khung chồng nhau nên khử trùng
    for area in areas:
        elements = fetch(AREAS[area])
        parsed = [row for row in map(to_row, elements) if row]
        print(f"{area}: {len(elements)} phần tử OSM, {len(parsed)} địa điểm dùng được")
        rows.update({row["source_id"]: row for row in parsed})
    await save(list(rows.values()))
    await engine.dispose()
    for category in sorted({row["category"] for row in rows.values()}):
        group = [row for row in rows.values() if row["category"] == category]
        known = sum(row["open_minutes"] is not None for row in group)
        print(f"  {category}: {len(group)} địa điểm, {known} đọc được giờ mở cửa")
    print(f"Đã lưu {len(rows)} địa điểm")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")  # console Windows mặc định cp1252
    parser = argparse.ArgumentParser()
    parser.add_argument("--area", choices=AREAS, action="append")
    asyncio.run(main(parser.parse_args().area or list(AREAS)))
