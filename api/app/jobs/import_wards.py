"""Ghi phường cho từng quán theo ranh giới hành chính của OpenStreetMap (ODbL).

Cấp quận đã bỏ từ 01/07/2025, nên địa chỉ ghi phường rồi tới thành phố.

python -m app.jobs.import_wards                      # tải từ Overpass
python -m app.jobs.import_wards --file wards.json    # dùng bản đã tải
"""

import argparse
import asyncio
import json
import sys
import time

import httpx
from sqlalchemy import text

from app.db import SessionLocal, engine
from app.jobs.import_osm import IMPORT_AREAS, OVERPASS, USER_AGENT

# Phường, xã ở Việt Nam sau khi bỏ cấp quận.
QUERY = (
    "[out:json][timeout:120];"
    'relation["boundary"="administrative"]["admin_level"="6"]({box});'
    "out geom;"
)
ATTEMPTS = 3


def fetch(bbox: tuple[float, float, float, float]) -> dict:
    query = QUERY.format(box=",".join(map(str, bbox)))
    for attempt in range(ATTEMPTS):
        response = httpx.post(
            OVERPASS, data={"data": query}, headers={"User-Agent": USER_AGENT}, timeout=150
        )
        if response.status_code < 429 or attempt == ATTEMPTS - 1:
            break
        time.sleep(30 * 2**attempt)  # máy chủ công cộng đang đầy thì đợi lâu dần
    response.raise_for_status()
    return response.json()


def wards(data: dict) -> list[tuple[str, str]]:
    """(tên, các đoạn viền ngoài dạng WKT) của từng phường, xã."""
    found = []
    for element in data.get("elements", []):
        name = element.get("tags", {}).get("name", "").strip()
        if not name.startswith(("Phường ", "Xã ")):
            continue
        lines = []
        for member in element.get("members", []):
            points = [p for p in member.get("geometry") or [] if p]
            if member.get("role") == "outer" and len(points) > 1:
                lines.append("(" + ",".join(f"{p['lon']} {p['lat']}" for p in points) + ")")
        if lines:
            found.append((name[:80], f"MULTILINESTRING({','.join(lines)})"))
    return found


# Ghép các đoạn viền thành vùng rồi gán cho quán nằm trong.
ASSIGN = text("""
    WITH area AS (
        SELECT ST_UnaryUnion(ST_Polygonize(part.geom)) AS geom
        FROM (SELECT (ST_Dump(ST_Node(ST_GeomFromText(:lines, 4326)))).geom) AS part
    )
    UPDATE places SET ward = :name FROM area
    WHERE area.geom IS NOT NULL AND ST_Covers(area.geom, places.geom::geometry)
""")


async def save(found: list[tuple[str, str]]) -> int:
    async with SessionLocal() as session:
        await session.execute(text("UPDATE places SET ward = NULL"))
        total = 0
        for name, lines in found:
            total += (await session.execute(ASSIGN, {"name": name, "lines": lines})).rowcount
        await session.commit()
    return total


async def covered() -> tuple[float, float, float, float]:
    """Khung bao mọi quán đang có (nam, tây, bắc, đông): nhập thêm vùng nào thì hỏi cả vùng đó."""
    async with SessionLocal() as session:
        row = (
            await session.execute(
                text(
                    "SELECT ST_YMin(e), ST_XMin(e), ST_YMax(e), ST_XMax(e) "
                    "FROM (SELECT ST_Extent(geom::geometry) AS e FROM places) AS all_places"
                )
            )
        ).one()
    return tuple(row) if row[0] is not None else IMPORT_AREAS["noi-thanh"]


async def main(path: str | None) -> None:
    if path:
        with open(path, encoding="utf-8") as source:
            data = json.load(source)
    else:
        data = fetch(await covered())
    found = wards(data)
    if not found:  # không xoá phường đang có chỉ vì câu trả lời rỗng
        print("Không thấy ranh giới phường nào, giữ nguyên dữ liệu.")
    else:
        print(f"{len(found)} phường, xã; đã ghi cho {await save(found)} quán")
    await engine.dispose()


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser()
    parser.add_argument("--file", help="JSON Overpass đã tải sẵn")
    asyncio.run(main(parser.parse_args().file))
