"""Máy tự kiểm quán ăn, cafe, photobooth bằng cách đối chiếu nhiều nguồn, rồi xếp hàng chờ người.

    python -m app.jobs.auto_verify [--dry-run] [--refresh] [--out ../reports/auto-verify.md]

Nguồn đối chiếu, đều miễn phí, tải về data-cache/ và dùng lại trong 14 ngày (--refresh để tải mới):
- Overture Maps bản mới nhất: quán còn trong dữ liệu không, độ tin cậy, trang Facebook cập nhật khi
  nào, có Foursquare, Microsoft... cùng ghi nhận không.
- OpenStreetMap (Overpass): quán ăn, cafe hiện có, và đường có tên để so toạ độ với địa chỉ.
- Trong app: đánh giá và bài viết đã duyệt, báo sai chưa xử lý, quán gần giống tên đứng sát.

Ghi vào auto_status, auto_score, auto_checks, auto_priority. KHÔNG đổi tên, loại, toạ độ, giờ, tag,
KHÔNG ghi verified_at: "máy thấy khớp" khác "người đã kiểm". Chỉ chạy trên database ở máy này.
"""

import argparse
import asyncio
import json
import re
import sys
import time
from collections import Counter, defaultdict
from datetime import UTC, datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import httpx
from shapely import MultiLineString, Point
from sqlalchemy import bindparam, text
from sqlalchemy.engine import make_url

from app.config import API_DIR, settings
from app.db import SessionLocal, engine
from app.jobs.import_overture import SAME_PLACE_M, same_name, words
from app.services.autocheck import (
    OSM_KIND,
    OVERTURE_KIND,
    Match,
    Signals,
    address_street,
    judge,
    street_key,
)
from app.services.distance import meters

CACHE = API_DIR.parent / "data-cache"
DEFAULT_OUT = API_DIR.parent / "reports" / "auto-verify.md"
MAX_AGE_DAYS = 14
BBOX = (105.68, 20.92, 105.99, 21.17)  # tây, nam, đông, bắc: bao mọi quán đang có
KINDS = ("restaurant", "cafe", "photobooth", "convenience", "fuel", "pharmacy", "hospital")
OVERPASS = (
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
)
USER_AGENT = "appfood-autoverify/0.1"
DATASETS = {  # nguồn gốc trong Overture -> tên hiển thị
    "meta": "Facebook (qua Overture)",
    "Microsoft": "Microsoft (qua Overture)",
    "Foursquare": "Foursquare (qua Overture)",
    "AllThePlaces": "AllThePlaces (qua Overture)",
}
COLUMNS = ["id", "names", "basic_category", "confidence", "operating_status", "sources", "bbox"]
CHAIN_COPY = "AllThePlaces (qua Overture)"
STATUS_RANK = {"conflict": 2, "review": 1, "ok": 0}
VN = ZoneInfo("Asia/Ho_Chi_Minh")


def guard() -> None:
    host = make_url(settings.database_url).host or ""
    if settings.app_env == "production" or host not in {"localhost", "127.0.0.1", "::1"}:
        sys.exit(f"Dừng: chỉ chạy trên database máy phát triển (host đang là {host!r}).")


def fresh(path: Path, refresh: bool) -> bool:
    return (
        not refresh and path.exists() and time.time() - path.stat().st_mtime < MAX_AGE_DAYS * 86400
    )


def say(message: str) -> None:
    print(message, flush=True)


# ---------- tải nguồn ----------


def overpass(query: str, path: Path, refresh: bool) -> list[dict] | None:
    """Trả None nếu không tải được và không có bản cũ: bỏ qua phép kiểm đó, không đoán."""
    if fresh(path, refresh):
        return json.loads(path.read_text(encoding="utf-8"))["elements"]
    for attempt in range(6):
        url = OVERPASS[attempt % len(OVERPASS)]
        try:
            response = httpx.post(
                url, data={"data": query}, headers={"User-Agent": USER_AGENT}, timeout=330
            )
            data = response.json() if response.status_code == 200 else None
        except (httpx.HTTPError, ValueError):
            data = None
        if data and "elements" in data and "remark" not in data:
            path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
            return data["elements"]
        say(f"  Overpass bận ({url}), thử lại")
        time.sleep(20 * (attempt + 1))
    if path.exists():
        say(f"  Dùng bản cũ {path.name}")
        return json.loads(path.read_text(encoding="utf-8"))["elements"]
    return None


def osm_places(refresh: bool) -> list[dict] | None:
    west, south, east, north = BBOX
    box = f"{south},{west},{north},{east}"
    query = (
        "[out:json][timeout:300];("
        f'nwr["amenity"~"^(restaurant|fast_food|food_court|cafe|ice_cream)$"]({box});'
        f'nwr["disused:amenity"~"^(restaurant|fast_food|cafe)$"]({box});'
        f'nwr["name"~"photo ?booth|photoism|life4cuts",i]({box});'
        f'nwr["amenity"~"^(fuel|pharmacy|hospital)$"]({box});'
        f'nwr["shop"~"^(convenience|supermarket|chemist)$"]({box});'
        ");out center tags;"
    )
    return overpass(query, CACHE / "osm-places.json", refresh)


def osm_streets(refresh: bool) -> dict[str, MultiLineString] | None:
    west, south, east, north = BBOX
    query = (
        f'[out:json][timeout:300];way["highway"]["name"]({south},{west},{north},{east});'
        "out tags geom;"
    )
    elements = overpass(query, CACHE / "osm-streets.json", refresh)
    if elements is None:
        return None
    lines = defaultdict(list)
    for way in elements:
        coords = [local(p["lat"], p["lon"]) for p in way.get("geometry", [])]
        if len(coords) < 2:
            continue
        for tag in ("name", "name:vi", "alt_name", "old_name"):
            if way["tags"].get(tag):
                for name in way["tags"][tag].split(";"):
                    key = street_key(name)
                    if len(key) >= 3:
                        lines[key].append(coords)
    return {key: MultiLineString(parts) for key, parts in lines.items()}


def local(lat: float, lng: float) -> tuple[float, float]:
    """Toạ độ phẳng tính bằng mét quanh Hà Nội, đủ để đo vài km."""
    return ((lng - 105.85) * 103_900, (lat - 21.03) * 111_000)


def overture(refresh: bool) -> list[dict] | None:
    import pyarrow as pa
    import pyarrow.parquet as pq

    cached = sorted(CACHE.glob("overture-*.parquet"))
    if cached and fresh(cached[-1], refresh):
        return pq.read_table(cached[-1]).to_pylist()
    try:
        from overturemaps import core

        release = core.get_latest_release()
        reader = core.record_batch_reader("place", bbox=BBOX, release=release)
        rows = []
        for batch in reader:
            for r in batch.select(
                [
                    "id",
                    "names",
                    "basic_category",
                    "confidence",
                    "operating_status",
                    "sources",
                    "bbox",
                    "addresses",
                ]
            ).to_pylist():
                name = (r["names"] or {}).get("primary") or ""
                if not name:
                    continue
                sources = r["sources"] or []
                updated = max(
                    (s["update_time"] or "" for s in sources if s["dataset"] != "Overture"),
                    default="",
                )
                rows.append(
                    {
                        "id": r["id"],
                        "name": name,
                        "kind": r["basic_category"] or "",
                        "confidence": r["confidence"],
                        "closed": r["operating_status"]
                        in ("temporarily_closed", "permanently_closed"),
                        "datasets": ",".join(
                            sorted({s["dataset"] for s in sources} - {"Overture"})
                        ),
                        "updated": updated[:10],
                        "address": (
                            ((r["addresses"] or [{}])[0] or {}).get("freeform") or ""
                        ).strip(),
                        "lat": r["bbox"]["ymin"],
                        "lng": r["bbox"]["xmin"],
                    }
                )
    except Exception as error:  # mạng, S3, đổi định dạng
        say(f"  Không tải được Overture: {error}")
        return pq.read_table(cached[-1]).to_pylist() if cached else None
    for old in cached:
        old.unlink()
    pq.write_table(pa.Table.from_pylist(rows), CACHE / f"overture-{release}.parquet")
    return rows


class Grid:
    """Xếp điểm theo ô khoảng 110 m để tìm quán cùng tên quanh một chỗ."""

    def __init__(self):
        self.cells = defaultdict(list)

    def add(self, lat: float, lng: float, item) -> None:
        self.cells[(round(lat * 1000), round(lng * 1000))].append((lat, lng, item))

    def near(self, lat: float, lng: float, radius: float):
        y, x = round(lat * 1000), round(lng * 1000)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                for there_lat, there_lng, item in self.cells.get((y + dy, x + dx), ()):
                    distance = meters(lat, lng, there_lat, there_lng)
                    if distance <= radius:
                        yield distance, item


# ---------- database ----------

PLACES_SQL = """
WITH dup AS (
    SELECT DISTINCT ON (p.id) p.id,
           '"' || q.name || '" cách ' || round(ST_Distance(p.geom, q.geom)) || ' m' AS detail
    FROM places p
    JOIN places q ON p.id <> q.id AND ST_DWithin(p.geom, q.geom, 50)
         AND similarity(unaccent(lower(p.name)), unaccent(lower(q.name))) >= 0.8
    WHERE p.status = 'open' AND q.status = 'open'
          AND p.category IN :kinds AND q.category IN :kinds
    ORDER BY p.id, ST_Distance(p.geom, q.geom)
)
SELECT p.id, p.source, p.source_id, p.name, p.category, p.address, p.origin, p.chain_listed,
       ST_Y(p.geom::geometry) AS lat, ST_X(p.geom::geometry) AS lng,
       dup.detail AS duplicate,
       (SELECT count(*) FROM reviews r WHERE r.place_id = p.id AND r.status = 'approved')
           AS reviews,
       (SELECT count(*) FROM mentions m JOIN social_links l ON l.id = m.link_id
        WHERE m.place_id = p.id AND l.status = 'approved') AS mentions,
       (SELECT array_agg(rp.reason) FROM reports rp
        WHERE rp.place_id = p.id AND rp.kind = 'place' AND rp.status = 'open') AS reports,
       (SELECT coalesce(sum(c.views + c.directions), 0) FROM place_counts c
        WHERE c.place_id = p.id AND c.day > current_date - 60) AS views
FROM places p
LEFT JOIN dup ON dup.id = p.id
WHERE p.status = 'open' AND p.category IN :kinds
"""

REASONS = {
    "closed": "đã đóng cửa hoặc không có ở đó",
    "location": "sai địa chỉ hoặc vị trí",
    "hours": "sai giờ mở cửa",
    "price": "sai giá",
    "name": "sai tên quán",
    "duplicate": "trùng với quán khác",
    "other": "chuyện khác",
}


async def load_places(session) -> list:
    query = text(PLACES_SQL).bindparams(bindparam("kinds", expanding=True))
    return list(await session.execute(query, {"kinds": list(KINDS)}))


async def save(session, results: list[tuple]) -> None:
    for start in range(0, len(results), 1000):
        chunk = results[start : start + 1000]
        await session.execute(
            text("""
                UPDATE places p SET auto_status = v.status, auto_score = v.score,
                    auto_priority = v.priority, auto_checks = v.checks, source_count = v.sources,
                    auto_checked_at = now()
                FROM jsonb_to_recordset(CAST(:rows AS jsonb))
                     AS v(id uuid, status text, score int, priority int, checks jsonb, sources int)
                WHERE p.id = v.id
            """),
            {
                "rows": json.dumps(
                    [
                        {
                            "id": str(i),
                            "status": s,
                            "score": sc,
                            "priority": pr,
                            "checks": ch,
                            "sources": n,
                        }
                        for i, s, sc, pr, ch, n in chunk
                    ],
                    ensure_ascii=False,
                )
            },
        )
    await session.commit()


# ---------- ghép tín hiệu ----------


async def save_origins(session, ov_by_id: dict) -> None:
    """Ghi bộ dữ liệu gốc và ngày của nó cho quán lấy từ Overture, để trang quán nói đúng."""
    rows = [
        {"id": i, "origin": o["datasets"][:64] or None, "day": o["updated"] or None}
        for i, o in ov_by_id.items()
    ]
    for start in range(0, len(rows), 5000):
        await session.execute(
            text("""
                UPDATE places p SET origin = v.origin, source_date = v.day
                FROM jsonb_to_recordset(CAST(:rows AS jsonb))
                     AS v(id text, origin text, day date)
                WHERE p.source = 'overture' AND p.source_id = v.id
            """),
            {"rows": json.dumps(rows[start : start + 5000])},
        )
    await session.commit()


def months_since(day: str, now: datetime) -> float | None:
    if not day:
        return None
    then = datetime.fromisoformat(day).replace(tzinfo=UTC)
    return (now - then).days / 30.4


def apply_chain(s: Signals, row) -> None:
    """Danh sách trên web của chuỗi: một nguồn, dù tới app qua AllThePlaces hay đọc thẳng."""
    copied = "AllThePlaces" in (row.origin or "")
    if row.source == "chain" and copied:  # chính bản ghi này đến từ AllThePlaces
        s.matches = [m for m in s.matches if m.source != CHAIN_COPY]
    mark = row.chain_listed
    if not mark:
        return
    if not mark["listed"]:
        s.unlisted_by = mark["brand"]
        return
    s.matches = [m for m in s.matches if m.source != CHAIN_COPY or m.closed]
    far = mark.get("m")
    s.matches.append(
        Match(f"Web của {mark['brand']}", far or 0, row.name, row.category, located=far is not None)
    )


def signals_for(row, ov_by_id, ov_grid, osm_by_id, osm_grid, streets, street_names, now):
    mine = words(row.name)
    s = Signals(
        name=row.name,
        category=row.category,
        address=row.address,
        imported_from=row.source,
        duplicate=row.duplicate,
        reports=[REASONS.get(r, r) for r in (row.reports or [])],
        reviews=row.reviews,
        mentions=row.mentions,
    )

    if ov_by_id is not None:
        own = ov_by_id.get(row.source_id) if row.source == "overture" else None
        if row.source == "overture":
            if own is None:  # đổi mã giữa hai bản: tìm lại theo tên và chỗ
                own = next(
                    (
                        o
                        for _, o in sorted(
                            ov_grid.near(row.lat, row.lng, SAME_PLACE_M), key=lambda t: t[0]
                        )
                        if same_name(mine, words(o["name"]))
                    ),
                    None,
                )
            s.in_latest = own is not None
            if own:
                s.confidence = own["confidence"]
                s.page_months = months_since(own["updated"], now)
                if own["closed"]:
                    s.matches.append(Match("Overture", 0, own["name"], None, closed=True))
                datasets = [d for d in (own["datasets"] or "").split(",") if d]
                s.chain_only = datasets == ["AllThePlaces"]
                # Bộ đã đẻ ra bản ghi không phải "nguồn khác" của chính nó.
                first = "meta" if "meta" in datasets else next(iter(datasets), None)
                for dataset in datasets:
                    if dataset != first and dataset in DATASETS:
                        s.matches.append(
                            Match(
                                DATASETS[dataset],
                                0,
                                own["name"],
                                OVERTURE_KIND.get(own["kind"]),
                                located=False,
                            )
                        )
        else:  # quán từ OSM hay nhập tay: Overture có cùng quán không
            best = min(
                (
                    (d, o)
                    for d, o in ov_grid.near(row.lat, row.lng, SAME_PLACE_M)
                    if same_name(mine, words(o["name"]))
                ),
                key=lambda t: t[0],
                default=None,
            )
            if best:
                d, o = best
                for dataset in (o["datasets"] or "meta").split(","):
                    if dataset in DATASETS:
                        s.matches.append(
                            Match(
                                DATASETS[dataset],
                                d,
                                o["name"],
                                OVERTURE_KIND.get(o["kind"]),
                                closed=o["closed"],
                            )
                        )

    if osm_by_id is not None:
        if row.source == "osm":
            own = osm_by_id.get(row.source_id)
            if own is None:
                s.osm_gone = True
            elif own["disused"]:
                s.matches.append(Match("OpenStreetMap", 0, own["name"], None, closed=True))
        else:
            best = min(
                (
                    (d, o)
                    for d, o in osm_grid.near(row.lat, row.lng, SAME_PLACE_M)
                    if same_name(mine, words(o["name"]))
                ),
                key=lambda t: t[0],
                default=None,
            )
            if best:
                d, o = best
                s.matches.append(
                    Match("OpenStreetMap", d, o["name"], o["kind"], closed=o["disused"])
                )

    apply_chain(s, row)

    if streets is not None:
        s.street = address_street(row.address, street_names)
        if s.street:
            s.street_words = len(s.street.split())
            s.street_m = streets[s.street].distance(Point(local(row.lat, row.lng)))
    return s


def osm_index(elements):
    by_id, grid = {}, Grid()
    for e in elements:
        tags = e.get("tags", {})
        name = tags.get("name:vi") or tags.get("name")
        position = e.get("center") or e
        if not name or "lat" not in position:
            continue
        disused = not {"amenity", "shop"} & set(tags) and any(
            k.startswith("disused:") for k in tags
        )
        item = {
            "name": name,
            "kind": OSM_KIND.get(
                tags.get("amenity") or tags.get("disused:amenity") or tags.get("shop")
            ),
            "disused": disused,
        }
        by_id[f"{e['type']}/{e['id']}"] = item
        grid.add(position["lat"], position["lon"], item)
    return by_id, grid


def priority(status: str, score: int, views: int) -> int:
    """Lỗi rõ trước, rồi quán nhiều người xem. Cùng mức thì: lỗi rõ điểm thấp trước (sai nhiều
    chỗ); chưa chắc thì điểm cao trước (gần khớp, người xem nhanh, thường là quán thật)."""
    tie = 100 - score if status == "conflict" else score
    return STATUS_RANK[status] * 10_000_000 + min(int(views), 99_999) * 100 + tie


# ---------- báo cáo ----------


def markdown(rows, verdicts, missing: list[str]) -> str:
    now = datetime.now(VN).strftime("%Y-%m-%d %H:%M")
    by_status = Counter(v.status for v in verdicts)
    total = len(verdicts)
    pct = lambda n: f"{n} ({round(100 * n / total) if total else 0}%)"  # noqa: E731
    lines = [
        "# Máy tự kiểm quán",
        "",
        f"Chạy lúc {now} (giờ Hà Nội). {total} nơi đang mở, đủ mọi loại.",
        "",
        "Máy chỉ kiểm: quán còn tồn tại, tên, loại, toạ độ có khớp địa chỉ. Giờ mở cửa và đặc điểm"
        " không kiểm được bằng máy.",
        "",
        f"- Khớp, không cần người xem: {pct(by_status['ok'])}",
        f"- Chưa đủ chắc, cần người xem: {pct(by_status['review'])}",
        f"- Có chỗ sai rõ, xem trước: {pct(by_status['conflict'])}",
        "",
    ]
    if missing:
        lines += [f"Không tải được: {', '.join(missing)}. Bỏ qua các phép kiểm đó lần này.", ""]
    problems = Counter(
        re.sub(r"\d[\d,]*( km| m)?", "…", c.text)
        for v in verdicts
        for c in v.checks
        if c.level == "fail"
    )
    kinds = Counter((r.category, v.status) for r, v in zip(rows, verdicts, strict=True))
    lines += [
        "## Theo loại",
        "",
        "| Loại | Khớp | Chưa chắc | Sai rõ |",
        "| --- | --- | --- | --- |",
    ]
    lines += [
        f"| {k} | {kinds[k, 'ok']} | {kinds[k, 'review']} | {kinds[k, 'conflict']} |" for k in KINDS
    ]
    lines += ["", "## Lỗi rõ hay gặp", ""]
    lines += [f"- {text}: {n}" for text, n in problems.most_common(10)] or ["Không có."]
    lines += ["", "## Cần xem trước (20 quán đầu hàng chờ)", ""]
    order = sorted(
        (v for v in zip(rows, verdicts, strict=True) if v[1].status != "ok"),
        key=lambda t: -priority(t[1].status, t[1].score, t[0].views),
    )
    for row, v in order[:20]:
        worst = next((c.text for c in v.checks if c.level == "fail"), None) or next(
            (c.text for c in v.checks if c.level == "warn"), "chưa đủ nguồn xác nhận"
        )
        lines.append(f"- {row.name}, {row.address or 'chưa có địa chỉ'}: {worst} `{row.id}`")
    lines += ["", 'Mở `/admin`, tab "Quán", tình trạng "Máy chưa chắc", để xem theo thứ tự này.']
    return "\n".join(lines) + "\n"


async def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true", help="chỉ in thống kê, không ghi")
    parser.add_argument("--refresh", action="store_true", help="tải lại nguồn dù bản cũ còn mới")
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    args = parser.parse_args()
    guard()
    CACHE.mkdir(exist_ok=True)
    missing = []

    say("Tải Overture...")
    ov = overture(args.refresh)
    ov_by_id, ov_grid = None, Grid()
    if ov is None:
        missing.append("Overture")
    else:
        ov_by_id = {o["id"]: o for o in ov}
        for o in ov:
            ov_grid.add(o["lat"], o["lng"], o)
    say("Tải quán trên OpenStreetMap...")
    osm = osm_places(args.refresh)
    osm_by_id, osm_grid = (None, None) if osm is None else osm_index(osm)
    if osm is None:
        missing.append("quán trên OpenStreetMap")
    say("Tải đường trên OpenStreetMap...")
    streets = osm_streets(args.refresh)
    if streets is None:
        missing.append("đường trên OpenStreetMap")
    street_names = set(streets or ())

    now = datetime.now(UTC)
    try:
        async with SessionLocal() as session:
            rows = await load_places(session)
            say(f"Chấm {len(rows)} quán...")
            points = Counter((round(r.lat, 5), round(r.lng, 5)) for r in rows)
            verdicts = []
            for r in rows:
                s = signals_for(
                    r, ov_by_id, ov_grid, osm_by_id, osm_grid, streets, street_names, now
                )
                s.same_point = points[(round(r.lat, 5), round(r.lng, 5))] - 1
                verdicts.append(judge(s))
            if not args.dry_run:
                if ov_by_id is not None:
                    await save_origins(session, ov_by_id)
                await save(
                    session,
                    [
                        (
                            r.id,
                            v.status,
                            v.score,
                            priority(v.status, v.score, r.views),
                            v.checks_json(),
                            v.sources,
                        )
                        for r, v in zip(rows, verdicts, strict=True)
                    ],
                )
    finally:
        await engine.dispose()
    report = markdown(rows, verdicts, missing)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(report, encoding="utf-8")
    say(report.split("## Lỗi")[0])
    say(("Chưa ghi gì (--dry-run). " if args.dry_run else "") + f"Đã ghi {args.out}")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    asyncio.run(main())
