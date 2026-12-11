"""Đối chiếu rồi nạp thêm hiệu thuốc, photobooth, Circle K, GS25.

    python -m app.jobs.import_chains [--apply] [--long-chau] [--refresh]

Không có --apply thì chỉ đối chiếu và viết báo cáo, không ghi gì. Nên đọc báo cáo trước khi ghi.

Nguồn, đều công khai và miễn phí, lưu ở data-cache/ và dùng lại trong 14 ngày:
- Circle K: danh sách trên web của chuỗi, qua bản chạy mới nhất của AllThePlaces (CC0).
- Long Châu: KHÔNG tự đọc. Web của chuỗi trả 403 cho job này (05/12/2026), nên chỉ đối chiếu nếu
  đã có data-cache/chains/long-chau.json, và chỉ nạp khi thêm --long-chau.
- GS25: danh sách Hà Nội trên web của chuỗi. Toạ độ lấy từ data-cache/chains/gs25-pins.json (đọc
  một lần ngày 11/12/2026 từ liên kết Google Maps mà GS25 công bố, theo quyết định của chủ dự án;
  job không tự gọi Google). Cửa hàng không có trong file thì suy từ số nhà và tên phố: chỉ nhận khi
  ít nhất 3 bản ghi khác tên trong Overture cùng số nhà đứng cách nhau không quá 40 m.
- OpenStreetMap và Overture (bản đã tải của auto_verify): hiệu thuốc, photobooth, và Circle K, GS25
  trên OSM mà app chưa có.

Cổng kiểm trước khi nạp: nằm trong khung app và trong địa giới Hà Nội, không cách phố ghi trong
địa chỉ quá 1 km, và (chuỗi ghi phường) nằm đúng phường đó. Nơi đã có, kể cả nơi đã ẩn vì đóng cửa,
không nạp lại. Cửa hàng cùng chuỗi đứng gần nhau hơn 120 m mà không ghép được một-một thì không
nạp: thường là một cửa hàng ghi hai địa chỉ.
Chỉ chạy trên database ở máy này. Sau khi ghi: chạy import_wards rồi auto_verify.
"""

import argparse
import asyncio
import json
import re
import statistics
import sys
import time
import unicodedata
from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import date, datetime
from pathlib import Path

import httpx
from shapely import MultiLineString, Point
from shapely.ops import polygonize, unary_union
from sqlalchemy import text

from app.db import SessionLocal, engine
from app.jobs import auto_verify, import_osm, import_wards
from app.jobs.auto_verify import CACHE, VN, fresh, guard, local, say
from app.jobs.import_overture import Seen, classify, fold
from app.services.autocheck import FAR_STREET_M, address_street
from app.services.distance import meters
from app.services.opening_hours import parse_opening_hours, to_multirange

CHAINS_DIR = CACHE / "chains"
DEFAULT_OUT = CACHE.parent / "reports" / "doi-chieu-chuoi.md"
AGENT = {"User-Agent": "appfood-import/0.1"}
ATP_LATEST = "https://data.alltheplaces.xyz/runs/latest.json"
GS25 = "https://gs25.com.vn/vi/store?city=ha-noi&page="
PAUSE_S = 1.0  # đọc chậm, không dồn lên web của người ta
SAME_STORE_M = 120  # cùng chuỗi mà gần hơn mức này thì là một cửa hàng
SPREAD_M, AGREE_NAMES = 40, 3  # suy vị trí từ số nhà: đo trên Circle K thì 20/20 lệch dưới 40 m
# Địa chỉ ghi rõ tỉnh khác thì dù toạ độ lọt vào Hà Nội cũng không nạp.
_ELSEWHERE = re.compile(r"\b(?:hung yen|bac ninh|vinh phuc|van giang|tu son)\b")
PHARMACY_SURE = 0.8  # độ tin cậy Overture tối thiểu để nạp thêm hiệu thuốc


@dataclass(frozen=True)
class Brand:
    key: str
    label: str
    category: str
    pattern: str  # so trên tên đã bỏ dấu
    name: str  # tên đặt cho nơi nạp mới
    origin: str


BRANDS = (
    Brand("circle-k", "Circle K", "convenience", r"circle ?-?k\b", "Circle K", "AllThePlaces"),
    Brand(
        "long-chau", "Long Châu", "pharmacy", r"long ?chau", "Nhà thuốc Long Châu", "web Long Châu"
    ),
    Brand("gs25", "GS25", "convenience", r"\bgs ?25\b", "GS25", "web GS25, vị trí suy từ số nhà"),
)


def brand_of(name: str, category: str) -> Brand | None:
    plain = fold(name)
    return next((b for b in BRANDS if b.category == category and re.search(b.pattern, plain)), None)


@dataclass
class Store:
    ref: str
    address: str
    lat: float | None
    lng: float | None
    name: str = ""
    hours: str | None = None
    ward: str | None = None  # phường chuỗi ghi
    day: str | None = None  # ngày nguồn ghi, nếu nguồn có ghi
    origin: str | None = None  # khác gốc chung của chuỗi thì ghi riêng


# ---------- đọc nguồn ----------


def get(url: str, timeout: float = 90) -> httpx.Response | None:
    for attempt in range(3):
        try:
            response = httpx.get(url, headers=AGENT, timeout=timeout, follow_redirects=True)
        except httpx.HTTPError as error:
            say(f"  Lỗi mạng ({url}): {error}")
        else:
            if response.status_code == 429:  # họ bảo dừng thì dừng
                sys.exit(f"Dừng: {url} trả 429. Chờ rồi chạy lại.")
            if response.status_code < 500:
                return response
        time.sleep(5 * (attempt + 1))
    return None


def cached(name: str, refresh: bool, read) -> object:
    path = CHAINS_DIR / f"{name}.json"
    if fresh(path, refresh):
        return json.loads(path.read_text(encoding="utf-8"))
    data = read()
    if not data:  # không ghi đè bản cũ bằng kết quả rỗng
        if path.exists():
            say(f"  Không đọc được {name}, dùng bản cũ")
            return json.loads(path.read_text(encoding="utf-8"))
        sys.exit(f"Dừng: không đọc được {name}")
    CHAINS_DIR.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    return data


def read_circle_k() -> dict | None:
    latest = get(ATP_LATEST)
    if latest is None:
        return None
    run = latest.json()
    base = run["output_url"].rsplit("/", 1)[0]
    response = get(f"{base}/output/circle_k_vn.geojson")
    if response is None or response.status_code != 200:
        return None
    return {"day": run["run_id"][:10], "features": response.json()["features"]}


def circle_k_stores(data: dict) -> list[Store]:
    return [
        Store(
            ref=str(f["properties"]["ref"]),
            address=(f["properties"].get("addr:full") or "").strip(),
            lng=f["geometry"]["coordinates"][0],
            lat=f["geometry"]["coordinates"][1],
            day=data["day"],
        )
        for f in data["features"]
        if f.get("geometry")
    ]


def clock_hours(raw: str | None) -> str | None:
    """'24/7' hoặc '07:00 - 22:00' thành cú pháp opening_hours; đọc không chắc thì bỏ."""
    if not raw:
        return None
    raw = raw.strip()
    if raw == "24/7":
        return raw
    found = re.fullmatch(r"(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})", raw)
    if not found or found.group(1) == found.group(2):
        return None
    spec = f"Mo-Su {found.group(1)}-{found.group(2)}"
    return spec if parse_opening_hours(spec) else None


def long_chau_stores(data: dict) -> list[Store]:
    return [
        Store(
            ref=s["ref"],
            address=s["address"],
            lat=s["lat"],
            lng=s["lng"],
            ward=s["ward"],
            hours=clock_hours(f"{s['open']} - {s['close']}" if s["open"] else None),
        )
        for s in data["shops"]
        if s["lat"] and s["lng"]
    ]


def gs25_page(html: str) -> dict | None:
    chunks = re.findall(r'self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)', html)
    flat = "".join(json.loads(c) for c in chunks)
    start = flat.find('"stores":{')
    if start < 0:
        return None
    return json.JSONDecoder().raw_decode(flat[start + len('"stores":') :])[0]


def read_gs25() -> list[dict] | None:
    stores = []
    for page in range(1, 40):
        response = get(f"{GS25}{page}", 40)
        time.sleep(PAUSE_S)
        block = None if response is None else gs25_page(response.text)
        if block is None:
            return None
        # Cố ý không giữ liên kết Google Maps.
        stores += [
            {
                "ref": s["slug"],
                "name": s["name"].strip(),
                "address": s["address"].strip(),
                "hours": s.get("openTime"),
            }
            for s in block["items"]
        ]
        if not block.get("hasNext"):
            return stores
    return stores


# ---------- suy vị trí từ số nhà ----------

_NUMBER = re.compile(
    r"(?<![\w/-])(\d+[a-z]?(?:[/-]\d+[a-z]?)*)(?![\w/-])\s*,?\s+(?:(?:pho|duong|dg|p\.|d\.|p|d)\s+)?"
)
_NOT_HOUSE = re.compile(
    r"\b(?:tang|ngo|ngach|hem|lo|o|toa|park|khu|kiot|ki ot|so lo)\s*(?:so\s*)?$"
)
_WARD = re.compile(r"\b(?:phuong|quan|huyen|thanh pho|ha noi)\b|\bxa\s+(?!dan\b)|\(")
_LANE = re.compile(r"\b(?:ngo|ngach|hem|ng\.)\s*\d")


def house_key(address: str | None, streets: set[str]) -> tuple[str, str] | None:
    """(số nhà, tên phố). Số của tầng, lô, toà không phải số nhà; địa chỉ trong ngõ thì bỏ."""
    if not address:
        return None
    plain = re.sub(r"\s+", " ", fold(address).replace(".", ". ")).strip()
    head = _WARD.split(plain)[0]
    if _LANE.search(head):
        return None
    for found in _NUMBER.finditer(head):
        if _NOT_HOUSE.search(head[: found.start()]):
            continue
        rest = re.split(r"[,;]| - ", head[found.end() :])[0].split()
        for size in range(min(len(rest), 6), 1, -1):
            street = " ".join(rest[:size])
            if street in streets:
                return found.group(1), street
    return None


def house_index(overture: list[dict], streets: set[str]) -> dict:
    index = defaultdict(list)
    for row in overture:
        key = house_key(row.get("address"), streets)
        if key:
            index[key].append((row["lat"], row["lng"], fold(row["name"])))
    return index


def locate(address: str, index: dict, streets: set[str], skip: str) -> tuple[float, float] | None:
    found = {}
    for lat, lng, name in index.get(house_key(address, streets), ()):
        if not re.search(skip, name):  # chính cửa hàng đó không tự làm chứng cho mình
            found[name] = (lat, lng)
    if len(found) < AGREE_NAMES:
        return None

    def middle(points):
        return statistics.median(p[0] for p in points), statistics.median(p[1] for p in points)

    centre = middle(found.values())
    close = [p for p in found.values() if meters(*centre, *p) <= SPREAD_M]
    if len(close) < AGREE_NAMES or len(close) * 3 < len(found) * 2:
        return None
    return middle(close)


GS25_PINNED = "web GS25, toạ độ từ liên kết Google Maps"


def gs25_store(s: dict, pins: dict, houses: dict, names: set[str]) -> Store:
    hours = clock_hours(s["hours"])
    if pin := pins.get(s["ref"]):
        return Store(s["ref"], s["address"], pin[0], pin[1], s["name"], hours, origin=GS25_PINNED)
    at = locate(s["address"], houses, names, r"\bgs ?25\b") or (None, None)
    return Store(s["ref"], s["address"], at[0], at[1], s["name"], hours)


# ---------- cổng kiểm ----------


def ward_areas(data: dict) -> dict:
    areas = {}
    for name, lines in import_wards.wards(data):
        parts = [
            [tuple(map(float, point.split())) for point in part.split(",")]
            for part in re.findall(r"\(([^()]+)\)", lines)
        ]
        shape = unary_union(list(polygonize(unary_union(MultiLineString(parts)))))
        if not shape.is_empty:
            areas[name] = shape
    return areas


def city_area(elements: list[dict]):
    """Địa giới Hà Nội. Khung toạ độ của app lấn sang Hưng Yên, Bắc Ninh."""
    parts = [
        [(p["lon"], p["lat"]) for p in m["geometry"] if p]
        for e in elements
        for m in e.get("members", [])
        if m.get("role") == "outer" and len(m.get("geometry") or []) > 1
    ]
    shape = unary_union(list(polygonize(unary_union(MultiLineString(parts)))))
    return None if shape.is_empty else shape


def gate(store: Store, areas: dict, streets: dict, names: set[str], city) -> str | None:
    """Lý do không nạp; None là qua."""
    west, south, east, north = auto_verify.BBOX
    if not (south <= store.lat <= north and west <= store.lng <= east):
        return "ngoài khung app"
    if not city.buffer(0.001).contains(Point(store.lng, store.lat)):
        return "ngoài địa giới Hà Nội"
    if not store.address:
        return "không có địa chỉ"
    if _ELSEWHERE.search(fold(store.address)):
        return "địa chỉ ghi tỉnh khác"
    street = address_street(store.address, names)
    if street and len(street.split()) >= 2:
        if streets[street].distance(Point(local(store.lat, store.lng))) > FAR_STREET_M:
            return "toạ độ cách phố ghi trong địa chỉ hơn 1 km"
    if store.ward and store.ward in areas:
        point = Point(store.lng, store.lat)
        if areas[store.ward].distance(point) > 0.0015:  # khoảng 150 m, ranh giới vẽ có sai số
            return "toạ độ không nằm trong phường chuỗi ghi"
    return None


# ---------- đối chiếu ----------


def pair_up(stores: list[Store], rows: list, streets: set[str]) -> dict[str, tuple]:
    """Ghép một-một cửa hàng của chuỗi với nơi đã có: cùng số nhà, hoặc gần nhau nhất trước."""
    options = []
    for store in stores:
        key = house_key(store.address, streets)
        for row in rows:
            far = None
            if store.lat is not None:
                far = meters(store.lat, store.lng, row.lat, row.lng)
            same_house = key is not None and key == house_key(row.address, streets)
            if far is not None and far <= SAME_STORE_M:
                options.append((far, store.ref, row, round(far)))
            elif same_house and (far is None or far <= 300):
                options.append(
                    (SAME_STORE_M + 1, store.ref, row, None if far is None else round(far))
                )
    pairs, taken = {}, set()
    for _, ref, row, far in sorted(options, key=lambda o: (o[0], o[1], str(o[2].id))):
        if ref not in pairs and row.id not in taken:
            pairs[ref] = (row, far)
            taken.add(row.id)
    return pairs


def tidy(address: str) -> str:
    """Danh sách Circle K hay dính nhãn "Phone:" bỏ trống ở cuối địa chỉ."""
    text = re.sub(r"[,;]?\s*phone\s*:.*$", "", address, flags=re.I)
    return unicodedata.normalize("NFC", text).strip(" ,")[:300]


def source_id(brand: Brand, store: Store) -> str:
    return f"{brand.key}:{store.ref}"[:64]


def new_row(brand: Brand, store: Store) -> dict:
    hours = store.hours
    return {
        "source": "chain",
        "source_id": source_id(brand, store),
        "name": brand.name,
        "category": brand.category,
        "sub_tags": [],
        "geom": f"SRID=4326;POINT({store.lng} {store.lat})",
        "address": tidy(store.address) or None,
        "opening_hours": {"raw": hours} if hours else None,
        "open_minutes": to_multirange(parse_opening_hours(hours)),
        "origin": store.origin or brand.origin,
        "source_date": date.fromisoformat(store.day) if store.day else None,
    }


PLACES = """
SELECT id, source, source_id, name, category, address, ward, status, origin,
       opening_hours IS NULL AND NOT edited_fields @> ARRAY['opening_hours'] AS needs_hours,
       ST_Y(geom::geometry) AS lat, ST_X(geom::geometry) AS lng
FROM places
"""


def reconcile(brand, stores, rows, areas, lines, names, city, capped=frozenset()):
    """Trả (số liệu, nơi nạp mới, đánh dấu trên nơi đã có, giờ cần điền, cửa hàng bị loại)."""
    today = datetime.now(VN).date().isoformat()
    mine = [r for r in rows if brand_of(r.name, r.category) == brand]
    own = {r.source_id for r in mine if r.source == "chain"}
    pairs = pair_up(stores, mine, names)
    added, marks, hours, rejected = [], [], [], []
    moved = []  # nơi nạp từ chuỗi nay có toạ độ tốt hơn lần trước
    for store in stores:
        if store.ref in pairs:
            row, far = pairs[store.ref]
            # Nơi lấy từ chính danh sách này thì không phải thêm một nguồn.
            if row.source != "chain" and not (row.origin or "") == brand.origin == "AllThePlaces":
                seen_at = {
                    "brand": brand.label,
                    "listed": True,
                    "m": far,
                    "day": store.day or today,
                }
                marks.append((row.id, seen_at))
            if store.hours and row.needs_hours:
                hours.append((row.id, store.hours))
            own_record = row.source == "chain" and row.source_id == source_id(brand, store)
            if own_record and store.origin and row.origin != store.origin:
                moved.append((row.id, store))
        elif source_id(brand, store) in own:
            continue
        elif store.lat is None:
            rejected.append((store, "chưa suy được vị trí"))
        elif reason := gate(store, areas, lines, names, city):
            rejected.append((store, reason))
        elif any(meters(store.lat, store.lng, r.lat, r.lng) <= SAME_STORE_M for r in mine):
            rejected.append((store, "đứng gần một cửa hàng đã có, có thể là một"))
        elif any(meters(store.lat, store.lng, *r["_at"]) <= SAME_STORE_M for r in added):
            rejected.append((store, "đứng gần một cửa hàng khác trong danh sách, có thể là một"))
        else:
            added.append({**new_row(brand, store), "_at": (store.lat, store.lng)})
    paired = {row.id for row, _ in pairs.values()}
    unlisted = []
    for row in mine:
        if row.id in paired or row.status != "open" or row.source == "chain":
            continue
        if any(
            s.lat is not None and meters(s.lat, s.lng, row.lat, row.lng) <= SAME_STORE_M
            for s in stores
        ):
            continue  # có cửa hàng của chuỗi ngay đó: bản ghi trùng chứ không phải bị gỡ
        # Chỉ kết luận "không có trong danh sách" khi danh sách đủ cả toạ độ cho chỗ đó.
        if brand.key == "circle-k" or (brand.key == "long-chau" and row.ward not in capped):
            unlisted.append(row)
            marks.append((row.id, {"brand": brand.label, "listed": False, "m": None, "day": today}))
    counts = {
        "Chuỗi công bố (trong khung)": len(stores),
        "App đang có": sum(r.status == "open" for r in mine),
        "Khớp nhau": len(pairs),
        "Trong đó đã ẩn vì đóng cửa": sum(row.status != "open" for row, _ in pairs.values()),
        "Nạp mới": len(added),
        "Không nạp": len(rejected),
        "App có mà danh sách không có": len(unlisted),
    }
    return counts, added, marks, hours, rejected, unlisted, moved


def extras(osm: list[dict], overture: list[dict], rows: list, added: list[dict], check):
    """Hiệu thuốc, photobooth từ OSM và Overture; Circle K, GS25 trên OSM mà app chưa có."""
    seen = Seen()
    chain_at = defaultdict(list)
    ids = {(r.source, r.source_id) for r in rows}
    for r in rows:
        seen.add(r.category, r.name, r.lat, r.lng)
        if brand := brand_of(r.name, r.category):
            chain_at[brand.key].append((r.lat, r.lng))
    for r in added:
        seen.add(r["category"], r["name"], *r["_at"])
        chain_at[r["source_id"].split(":")[0]].append(r["_at"])

    def known(category, name, lat, lng):
        brand = brand_of(name, category)
        near = brand and any(meters(lat, lng, *at) <= SAME_STORE_M for at in chain_at[brand.key])
        return near or seen.has(category, name, lat, lng)

    from_osm, from_overture, skipped = [], [], Counter()
    for element in osm:
        row = import_osm.to_row(element)
        if row is None or ("osm", row["source_id"]) in ids:
            continue
        brand = brand_of(row["name"], row["category"])
        if row["category"] not in ("pharmacy", "photobooth") and brand is None:
            continue
        at = element.get("center") or element
        if known(row["category"], row["name"], at["lat"], at["lon"]):
            continue
        # Chuỗi đã có danh sách đủ toạ độ mà không ghi chỗ này thì không nạp.
        if brand and brand.key in ("circle-k", "long-chau"):
            skipped[f"{brand.label} trên OSM nhưng web của chuỗi không ghi"] += 1
            continue
        # Nơi trên OSM thường thiếu địa chỉ: vẫn nhận, toạ độ do người vẽ đặt.
        store = Store(row["source_id"], row["address"] or row["name"], at["lat"], at["lon"])
        if reason := check(store):
            skipped[f"OpenStreetMap {reason}"] += 1
            continue
        seen.add(row["category"], row["name"], at["lat"], at["lon"])
        from_osm.append(row)

    for item in sorted(overture, key=lambda o: -o["confidence"]):
        if item["closed"] or ("overture", item["id"]) in ids:
            continue
        category = classify(item["kind"], "", item["name"], item["confidence"])
        if category not in ("pharmacy", "photobooth") or brand_of(item["name"], category):
            continue
        if known(category, item["name"], item["lat"], item["lng"]):
            continue
        if not item.get("address"):
            skipped[f"{category} Overture không có địa chỉ"] += 1
            continue
        if category == "pharmacy" and item["confidence"] < PHARMACY_SURE:
            skipped[f"hiệu thuốc Overture tin dưới {round(PHARMACY_SURE * 100)}%"] += 1
            continue
        if reason := check(Store(item["id"], item["address"], item["lat"], item["lng"])):
            skipped[f"Overture {reason}"] += 1
            continue
        seen.add(category, item["name"], item["lat"], item["lng"])
        from_overture.append(
            {
                "source": "overture",
                "source_id": item["id"],
                "name": item["name"][:120],
                "category": category,
                "sub_tags": [],
                "geom": f"SRID=4326;POINT({item['lng']} {item['lat']})",
                "address": item["address"][:300],
                "opening_hours": None,
                "open_minutes": None,
                "origin": item["datasets"][:64] or None,
                "source_date": date.fromisoformat(item["updated"]) if item["updated"] else None,
            }
        )
    return from_osm, from_overture, skipped


async def write(new_chain, from_osm, from_overture, marks, hours, moved=()) -> None:
    for rows in (new_chain, from_osm, from_overture):
        if rows:
            await import_osm.save([{k: v for k, v in r.items() if k != "_at"} for r in rows])
    async with SessionLocal() as session:
        # Làm lại từ đầu: dấu cũ của lần đối chiếu trước không còn đúng.
        await session.execute(text("UPDATE places SET chain_listed = NULL"))
        for place_id, store in moved:
            await session.execute(
                text(
                    "UPDATE places SET geom = ST_SetSRID(ST_MakePoint(:lng, :lat), 4326), "
                    "origin = :origin, data_updated_at = now() "
                    "WHERE id = :id AND NOT edited_fields @> ARRAY['geom']"
                ),
                {"id": place_id, "lat": store.lat, "lng": store.lng, "origin": store.origin},
            )
        for place_id, mark in marks:
            await session.execute(
                text("UPDATE places SET chain_listed = CAST(:mark AS jsonb) WHERE id = :id"),
                {"id": place_id, "mark": json.dumps(mark, ensure_ascii=False)},
            )
        for place_id, spec in hours:
            minutes = to_multirange(parse_opening_hours(spec))
            statement = text(
                "UPDATE places SET opening_hours = CAST(:raw AS jsonb), open_minutes = :minutes "
                "WHERE id = :id AND opening_hours IS NULL"
            ).bindparams(minutes=minutes)
            await session.execute(statement, {"id": place_id, "raw": json.dumps({"raw": spec})})
        await session.commit()


def report(sections, from_osm, from_overture, skipped, hours, applied) -> str:
    now = datetime.now(VN).strftime("%Y-%m-%d %H:%M")
    lines = [
        "# Đối chiếu trước khi nạp",
        "",
        f"Chạy lúc {now} (giờ Hà Nội). " + ("ĐÃ GHI vào database." if applied else "Chưa ghi gì."),
        "",
    ]
    labels = list(sections[0][1])
    lines += [
        "| Số liệu | " + " | ".join(brand.label for brand, *_ in sections) + " |",
        "| --- |" + " --- |" * len(sections),
    ]
    lines += [f"| {k} | " + " | ".join(str(s[1][k]) for s in sections) + " |" for k in labels]
    lines += ["", 'Dòng "Nạp mới" của Long Châu chỉ được ghi khi chạy với --long-chau.']
    lines += ["", "## Nạp thêm từ OpenStreetMap và Overture", ""]
    for title, rows in (("OpenStreetMap", from_osm), ("Overture", from_overture)):
        counted = Counter(r["category"] for r in rows)
        lines.append(
            f"- {title}: " + (", ".join(f"{k} {n}" for k, n in counted.items()) or "không")
        )
    lines += [f"- Bỏ, {what}: {n}" for what, n in skipped.items()]
    lines += ["", f"Giờ mở cửa điền thêm cho nơi đã có: {len(hours)}.", ""]
    for brand, _, rejected, unlisted in sections:
        lines += [f"## {brand.label}: không nạp", ""]
        why = Counter(reason for _, reason in rejected)
        lines += [f"- {reason}: {n}" for reason, n in why.most_common()] or ["Không có."]
        lines += [
            f"  - {s.name or brand.name}, {s.address} ({reason})"
            for s, reason in rejected
            if reason != "chưa suy được vị trí"
        ][:30]
        lines += ["", f"## {brand.label}: app có mà danh sách của chuỗi không có", ""]
        lines += [
            f"- {r.name}, {r.address or 'chưa có địa chỉ'} `{r.id}`" for r in unlisted[:60]
        ] or ["Không có, hoặc không đủ dữ liệu để kết luận."]
        lines.append("")
    return "\n".join(lines)


async def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="ghi vào database")
    parser.add_argument("--long-chau", action="store_true", help="nạp cả Long Châu từ file đã có")
    parser.add_argument("--refresh", action="store_true", help="đọc lại nguồn dù bản cũ còn mới")
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    args = parser.parse_args()
    guard()
    CACHE.mkdir(exist_ok=True)

    overture = auto_verify.overture(args.refresh)
    if overture and "address" not in overture[0]:  # bản tải trước đây chưa giữ địa chỉ
        overture = auto_verify.overture(True)
    osm = auto_verify.osm_places(args.refresh)
    lines = auto_verify.osm_streets(args.refresh)
    if not overture or osm is None or lines is None:
        sys.exit("Dừng: thiếu Overture hoặc OpenStreetMap để đối chiếu.")
    names = set(lines)
    try:
        west, south, east, north = auto_verify.BBOX
        query = import_wards.QUERY.format(box=f"{south},{west},{north},{east}")
        CHAINS_DIR.mkdir(parents=True, exist_ok=True)
        wards = auto_verify.overpass(query, CHAINS_DIR / "wards.json", args.refresh)
        if wards is None:
            sys.exit("Dừng: không tải được ranh giới phường.")
        areas = ward_areas({"elements": wards})
        say(f"{len(areas)} phường, xã trong khung")
        query = (
            '[out:json][timeout:120];relation["boundary"="administrative"]["admin_level"="4"]'
            f'["name"~"Hà Nội"]({south},{west},{north},{east});out geom;'
        )
        found = auto_verify.overpass(query, CHAINS_DIR / "city.json", args.refresh)
        city = city_area(found or [])
        if city is None:
            sys.exit("Dừng: không tải được địa giới Hà Nội.")
        async with SessionLocal() as session:
            rows = list(await session.execute(text(PLACES)))
        say("Đọc Circle K...")
        circle_k = circle_k_stores(cached("circle-k", args.refresh, read_circle_k))
        saved = CHAINS_DIR / "long-chau.json"
        long_chau = json.loads(saved.read_text(encoding="utf-8")) if saved.exists() else None
        say("Đọc GS25...")
        houses = house_index(overture, names)
        pinned = CHAINS_DIR / "gs25-pins.json"
        pins = json.loads(pinned.read_text(encoding="utf-8")) if pinned.exists() else {}
        listed = cached("gs25", args.refresh, read_gs25)
        gs25 = [gs25_store(s, pins, houses, names) for s in listed]
        inside = lambda s: s.lat is None or (south <= s.lat <= north and west <= s.lng <= east)  # noqa: E731
        inputs = {
            "circle-k": ([s for s in circle_k if inside(s)], frozenset()),
            "gs25": (gs25, frozenset()),
        }
        if long_chau:
            found = [s for s in long_chau_stores(long_chau) if inside(s)]
            inputs["long-chau"] = (found, frozenset(long_chau["capped"]))
        sections, new_chain, marks, hours, held, moved = [], [], [], [], [], []
        for brand in BRANDS:
            if brand.key not in inputs:
                continue
            stores, capped = inputs[brand.key]
            counts, added, found, filled, rejected, unlisted, shifted = reconcile(
                brand, stores, rows, areas, lines, names, city, capped
            )
            sections.append((brand, counts, rejected, unlisted))
            if brand.key == "long-chau" and not args.long_chau:
                held = added  # đối chiếu thôi, chưa được phép nạp
                continue
            new_chain += added
            marks += found
            hours += filled
            moved += shifted
        from_osm, from_overture, skipped = extras(
            osm, overture, rows, new_chain, lambda s: gate(s, areas, lines, names, city)
        )
        if held:
            skipped["Long Châu đã đối chiếu nhưng chưa được phép nạp (thêm --long-chau)"] = len(
                held
            )
        if args.apply:
            await write(new_chain, from_osm, from_overture, marks, hours, moved)
    finally:
        await engine.dispose()
    body = report(sections, from_osm, from_overture, skipped, hours, args.apply)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(body, encoding="utf-8")
    say(body.split(": không nạp")[0].rsplit("## ", 1)[0])
    say(f"Đã ghi báo cáo {args.out}")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    asyncio.run(main())
