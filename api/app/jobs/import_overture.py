"""Nhập địa điểm từ Overture Maps, chủ đề places (CDLA-Permissive-2.0 hoặc Apache-2.0 tuỳ nguồn).

Tải trước bằng công cụ chính thức (pip install overturemaps), rồi nhập:

    overturemaps download --bbox=105.74,20.96,105.92,21.10 -f geojson --type=place -o places.geojson
    python -m app.jobs.import_overture places.geojson [--dry-run]

Dữ liệu chủ yếu đến từ trang Facebook của quán nên có cả rác: chỉ nhận độ tin cậy đủ cao và lọc
theo tên. Overture không có giờ mở cửa. Nơi đã có từ OpenStreetMap hoặc nhập tay thì bỏ qua.
"""

import argparse
import asyncio
import json
import re
import sys
import unicodedata
from collections import Counter, defaultdict
from datetime import date

from geoalchemy2 import Geometry
from sqlalchemy import cast, func, select

from app.db import SessionLocal, engine
from app.jobs.import_osm import save
from app.models import Place
from app.services.distance import meters

SAME_PLACE_M = 80

# Cố ý không nhập bar, pub, quán rượu (mục 9: giới hạn tuổi).
BAR = re.compile(r"\b(bar|pub|lounge|karaoke|club)\b", re.I)
PHARMACY = re.compile(r"nha thuoc|hieu thuoc|quay thuoc|pharma|long chau|an khang")
# Công ty, xưởng, dịch vụ khác lẫn trong danh mục ăn uống và bán lẻ.
NOT_SHOP = re.compile(
    r"cong ty|thiet bi|\bnails?\b|bam lo|\bspa\b|tuyen dung|si le|nhuong quyen"
    r"|cua luoi|\blaptop\b|thue xe|cho thue|bat dong san ha noi|may chieu"
    r"|day them|gia su|do da 2hand"
)
FUEL = re.compile(r"xang|petrol|pvoil|pv oil")
NOT_FUEL = re.compile(r"\bgas\b|bep|thiet bi|son dau|phu tung|dau nhon|vat tu")
BOOTH = re.compile(r"photo ?booth|photoism|life ?4 ?cuts|photo ?autom|self ?booth")
# Cửa hàng gốm, ấm chén, nội thất bị xếp nhầm vào quán uống.
CRAFT = re.compile(r"gom su|am chen|do gom|noi that")
SAYS_CAFE = re.compile(r"cafe|coffee|ca phe|\btra\b|\btea\b")
NOT_BOOTH = re.compile(r"cuoi|su kien|event|wedding|thue|xuong|thiet bi|nhuong quyen|ban |agency")
DINING = {"diner", "dessert_shop", "ice_cream_shop", "sandwich_shop"}


def fold(text: str) -> str:
    plain = unicodedata.normalize("NFD", text.lower().replace("đ", "d"))
    return "".join(c for c in plain if not unicodedata.combining(c))


# Chữ chung chung không giúp phân biệt hai quán.
FILLER = {"quan", "nha", "hang", "cafe", "ca", "phe", "coffee", "tiem", "cua", "hieu", "va", "the"}


def words(name: str) -> frozenset[str]:
    found = frozenset(re.findall(r"\w+", fold(name))) - FILLER
    return found or frozenset(re.findall(r"\w+", fold(name)))


def same_name(a: frozenset[str], b: frozenset[str]) -> bool:
    shared = len(a & b)
    return bool(shared) and (shared / len(a | b) >= 0.6 or shared == min(len(a), len(b)) >= 2)


def not_a_shop(plain: str) -> bool:
    """Tên cho thấy đây không phải nơi ăn uống, mua thuốc hay đổ xăng."""
    if BAR.search(plain) or NOT_SHOP.search(plain):
        return True
    return bool(CRAFT.search(plain)) and not SAYS_CAFE.search(plain)


def classify(basic: str | None, primary: str, name: str, confidence: float) -> str | None:
    plain = fold(name)
    if BOOTH.search(plain):
        return "photobooth" if confidence >= 0.3 and not NOT_BOOTH.search(plain) else None
    if not_a_shop(plain):
        return None
    if basic in ("restaurant", "fast_food_restaurant") or (
        basic == "casual_eatery" and primary in DINING
    ):
        return "restaurant" if confidence >= 0.6 else None
    if basic in ("cafe", "coffee_shop"):
        return "cafe" if confidence >= 0.6 and primary != "internet_cafe" else None
    if basic == "pharmacy_and_drug_store":
        return "pharmacy" if confidence >= 0.5 and PHARMACY.search(plain) else None
    if basic == "convenience_store":
        return "convenience" if confidence >= 0.7 else None
    if basic == "gas_station":
        wanted = FUEL.search(plain) and not NOT_FUEL.search(plain)
        return "fuel" if confidence >= 0.5 and wanted else None
    # Không lấy bệnh viện: danh mục này lẫn quá nhiều thứ để chỉ cho người đang ốm.
    return None


def origin_of(sources: list[dict] | None) -> tuple[str | None, date | None]:
    """Bộ dữ liệu gốc (bỏ dòng của chính Overture) và ngày mới nhất các bộ đó ghi."""
    own = [s for s in sources or [] if s.get("dataset") and s["dataset"] != "Overture"]
    names = ",".join(sorted({s["dataset"] for s in own}))[:64]
    day = max((s.get("update_time") or "" for s in own), default="")[:10]
    return names or None, date.fromisoformat(day) if day else None


def to_row(feature: dict) -> dict | None:
    properties = feature["properties"]
    name = ((properties.get("names") or {}).get("primary") or "").strip()
    if not 2 <= len(name) <= 120:
        return None
    if properties.get("operating_status") in ("temporarily_closed", "permanently_closed"):
        return None
    primary = (properties.get("taxonomy") or {}).get("primary") or ""
    confidence = properties.get("confidence") or 0
    category = classify(properties.get("basic_category"), primary, name, confidence)
    if category is None:
        return None
    lng, lat = feature["geometry"]["coordinates"]
    address = ((properties.get("addresses") or [{}])[0].get("freeform") or "").strip()
    cuisine = primary.removesuffix("_restaurant") if primary.endswith("_restaurant") else ""
    origin, source_date = origin_of(properties.get("sources"))
    return {
        "origin": origin,
        "source_date": source_date,
        "source": "overture",
        "source_id": feature["id"],
        "name": name,
        "category": category,
        "sub_tags": [cuisine] if cuisine and cuisine != "fast_food" else [],
        "geom": f"SRID=4326;POINT({lng} {lat})",
        "address": address[:300] or None,
        "opening_hours": None,
        "open_minutes": None,
        # Hai khoá dưới chỉ để khử trùng, bỏ trước khi lưu.
        "_at": (lat, lng),
        "_confidence": confidence,
    }


class Seen:
    """Nơi đã có, xếp theo ô khoảng 110 m để so nhanh."""

    def __init__(self):
        self.cells = defaultdict(list)

    @staticmethod
    def _cell(lat, lng):
        return round(lat * 1000), round(lng * 1000)

    def add(self, category, name, lat, lng):
        self.cells[(category, *self._cell(lat, lng))].append((words(name), lat, lng))

    def has(self, category, name, lat, lng) -> bool:
        mine, (y, x) = words(name), self._cell(lat, lng)
        return any(
            same_name(mine, other) and meters(lat, lng, there_lat, there_lng) <= SAME_PLACE_M
            for dy in (-1, 0, 1)
            for dx in (-1, 0, 1)
            for other, there_lat, there_lng in self.cells.get((category, y + dy, x + dx), ())
        )


def dedupe(rows: list[dict], seen: Seen) -> list[dict]:
    kept = []
    for row in sorted(rows, key=lambda r: -r["_confidence"]):
        lat, lng = row["_at"]
        if seen.has(row["category"], row["name"], lat, lng):
            continue
        seen.add(row["category"], row["name"], lat, lng)
        kept.append({k: v for k, v in row.items() if not k.startswith("_")})
    return kept


async def main(path: str, dry_run: bool) -> None:
    with open(path, encoding="utf-8") as file:
        features = json.load(file)["features"]
    rows = [row for row in map(to_row, features) if row]
    point = cast(Place.geom, Geometry)
    seen = Seen()
    async with SessionLocal() as session:
        known = await session.execute(
            select(Place.category, Place.name, func.ST_Y(point), func.ST_X(point)).where(
                Place.source != "overture"
            )
        )
        for row in known:
            seen.add(*row)
    kept = dedupe(rows, seen)
    print(f"{len(features)} địa điểm Overture, {len(rows)} đúng loại, {len(kept)} chưa có")
    for category, count in sorted(Counter(r["category"] for r in kept).items()):
        print(f"  {category}: {count}")
    if not dry_run:
        await save(kept)
        print("Đã lưu")
    await engine.dispose()


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser()
    parser.add_argument("path")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    asyncio.run(main(args.path, args.dry_run))
