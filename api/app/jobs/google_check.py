"""Rà quán ăn, cafe với Google Maps qua Places API (New), bằng key của chính người chạy.

    python -m app.jobs.google_check plan                  # ước lượng số lượt, không gọi Google
    python -m app.jobs.google_check fetch --max-calls 20  # gọi tối đa 20 lượt, chạy lại thì đi tiếp
    python -m app.jobs.google_check fetch --max-calls 900 --hours  # thêm giờ mở cửa, giá cao hơn
    python -m app.jobs.google_check report                # đối chiếu, ghi báo cáo

Chỉ đọc database, KHÔNG sửa quán nào. Dữ liệu Google nằm riêng ở data-cache/google/ (không commit).
Điều khoản Google chỉ cho giữ toạ độ tạm 30 ngày (mã place ID giữ được lâu), nên bản ghi quá hạn bị
xoá mỗi lần chạy. Điều khoản cũng không cho bày dữ liệu này trên bản đồ không phải của Google: phải
gỡ trước khi công khai app.

Cách gọi: Nearby Search trả tối đa 20 nơi, không có trang sau. Chia vùng có quán thành các ô chữ
nhật, mỗi ô tối đa mươi quán đang có; ô nào trả đủ 20 thì chia bốn rồi hỏi lại. Lưới ô được lưu để
lần chạy sau không hỏi lại ô cũ. Chỗ app chưa có quán nào thì không được rà.
"""

import argparse
import asyncio
import json
import sys
import time
from collections import Counter, defaultdict
from dataclasses import dataclass
from math import floor
from pathlib import Path

import httpx
from sqlalchemy import text

from app.config import settings
from app.db import SessionLocal, engine
from app.jobs.auto_verify import BBOX, CACHE, guard, say
from app.jobs.import_overture import same_name, words
from app.services.distance import meters

STORE = CACHE / "google" / "nearby.json"
RESULT = CACHE / "google" / "result.json"
REPORT = CACHE.parent / "reports" / "doi-chieu-google.md"
URL = "https://places.googleapis.com/v1/places:searchNearby"
TYPES = ["restaurant", "cafe", "coffee_shop"]
FIELDS = (  # đều thuộc bậc "Nearby Search Pro"
    "places.id,places.displayName,places.formattedAddress,places.location,"
    "places.businessStatus,places.primaryType,places.googleMapsUri"
)
HOURS_FIELD = ",places.regularOpeningHours"  # đẩy lượt gọi lên bậc "Enterprise"
FULL = 20  # số nơi tối đa một lượt trả về
KEEP_DAYS = 30
START_SIDE_M = 1500  # ô ban đầu không rộng hơn mức này
LEAF_PLACES = 12  # ô ban đầu chứa nhiều quán của mình hơn mức này thì cắt đôi
PAD = 0.0009  # nới mép ô khoảng 100 m, để quán lệch toạ độ chút vẫn lọt vào
MIN_SIDE_M = 40
SAME_M = 150  # trùng tên và gần hơn mức này là cùng một quán
MOVED_M = 600  # trùng tên trong khoảng này thì có thể toạ độ một bên sai
# (giá USD cho 1000 lượt, số lượt miễn phí mỗi tháng), tra ngày 11/12/2026; Google có thể đổi.
PRICE = {"pro": (32, 5000), "enterprise": (35, 1000)}
PAUSE_S = 0.1

Point = tuple[float, float]  # (lat, lng)


@dataclass(frozen=True)
class Cell:
    west: float
    south: float
    east: float
    north: float

    @property
    def key(self) -> str:
        return f"{self.west:.6f},{self.south:.6f},{self.east:.6f},{self.north:.6f}"

    @property
    def center(self) -> Point:
        return (self.south + self.north) / 2, (self.west + self.east) / 2

    @property
    def side(self) -> float:
        lat, lng = self.center
        return max(meters(self.south, lng, self.north, lng), meters(lat, self.west, lat, self.east))

    @property
    def radius(self) -> float:
        """Hình tròn trùm kín ô."""
        return meters(*self.center, self.north, self.east) + 1

    def holds(self, p: Point) -> bool:
        return self.south <= p[0] < self.north and self.west <= p[1] < self.east

    def split(self) -> list["Cell"]:
        lat, lng = self.center
        return [
            Cell(self.west, self.south, lng, lat),
            Cell(lng, self.south, self.east, lat),
            Cell(self.west, lat, lng, self.north),
            Cell(lng, lat, self.east, self.north),
        ]


def grid(points: list[Point], box=BBOX) -> list[Cell]:
    """Cắt đôi theo trung vị tới khi mỗi ô ít quán; ô đông quán xếp trước."""
    leaves: list[tuple[int, Cell]] = []
    stack = [[p for p in points if Cell(*box).holds(p)]]
    while stack:
        inside = stack.pop()
        if not inside:
            continue
        lats, lngs = [p[0] for p in inside], [p[1] for p in inside]
        south, north, west, east = min(lats), max(lats), min(lngs), max(lngs)
        tall = meters(south, west, north, west)
        wide = meters(south, west, south, east)
        size = max(tall, wide)
        if size <= MIN_SIDE_M * 2 or (len(inside) <= LEAF_PLACES and size <= START_SIDE_M):
            cell = Cell(west - PAD, south - PAD, east + PAD, north + PAD)
            leaves.append((len(inside), cell))
            continue
        axis = 0 if tall >= wide else 1
        values = sorted(p[axis] for p in inside)
        mid = values[len(values) // 2]
        if mid == values[0]:  # quá nửa trùng một giá trị: cắt ngay sau giá trị đó
            mid = next(v for v in values if v > mid)
        stack += [[p for p in inside if p[axis] < mid], [p for p in inside if p[axis] >= mid]]
    return [cell for _, cell in sorted(leaves, key=lambda leaf: (-leaf[0], leaf[1].key))]


def load(path: Path | None = None, now: float | None = None) -> dict:
    """Đọc kho, bỏ mọi thứ quá 30 ngày (ô chứa chúng sẽ được hỏi lại)."""
    path = path or STORE
    data = {"grid": [], "cells": {}, "places": {}}
    if path.exists():
        data = json.loads(path.read_text(encoding="utf-8"))
    limit = (now or time.time()) - KEEP_DAYS * 86400
    data["cells"] = {k: v for k, v in data["cells"].items() if v["at"] > limit}
    data["places"] = {k: v for k, v in data["places"].items() if v["at"] > limit}
    return data


def save(data: dict, path: Path | None = None) -> None:
    path = path or STORE
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_suffix(".tmp")
    temp.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    temp.replace(path)


def pending(leaves: list[Cell], done: dict) -> list[Cell]:
    """Các ô còn phải hỏi: ô đã hỏi mà trả đủ 20 thì thay bằng bốn ô con."""
    todo: list[Cell] = []
    stack = list(reversed(leaves))
    while stack:
        cell = stack.pop()
        seen = done.get(cell.key)
        if seen is None:
            todo.append(cell)
        elif seen["full"] and cell.side > MIN_SIDE_M * 2:
            stack += reversed(cell.split())
    return todo


def covered(point: Point, leaves: list[Cell], done: dict) -> bool:
    """Chỗ này đã hỏi hết chưa (ô nhỏ nhất chứa nó trả chưa đủ 20)."""
    cell = next((c for c in leaves if c.holds(point)), None)
    while cell is not None:
        seen = done.get(cell.key)
        if seen is None:
            return False
        if not seen["full"]:
            return True
        cell = (
            next((c for c in cell.split() if c.holds(point)), None)
            if (cell.side > MIN_SIDE_M * 2)
            else None
        )
    return False


def entry(place: dict, now: float) -> dict:
    spot = place.get("location") or {}
    return {
        "name": (place.get("displayName") or {}).get("text") or "",
        "address": place.get("formattedAddress"),
        "lat": spot.get("latitude"),
        "lng": spot.get("longitude"),
        "business": place.get("businessStatus"),
        "type": place.get("primaryType"),
        "uri": place.get("googleMapsUri"),
        "hours": place.get("regularOpeningHours"),
        "at": now,
    }


async def fetch(
    client: httpx.AsyncClient,
    key: str,
    data: dict,
    todo: list[Cell],
    max_calls: int,
    hours: bool = False,
    path: Path | None = None,
) -> int:
    """Hỏi tối đa max_calls ô. Lỗi từ Google thì dừng hẳn, không thử dồn."""
    calls = 0
    queue = list(reversed(todo))
    headers = {
        "X-Goog-Api-Key": key,
        "X-Goog-FieldMask": FIELDS + (HOURS_FIELD if hours else ""),
    }
    try:
        while queue and calls < max_calls:
            cell = queue.pop()
            lat, lng = cell.center
            body = {
                "includedTypes": TYPES,
                "maxResultCount": FULL,
                "languageCode": "vi",
                "rankPreference": "DISTANCE",
                "locationRestriction": {
                    "circle": {
                        "center": {"latitude": lat, "longitude": lng},
                        "radius": round(cell.radius, 1),
                    }
                },
            }
            answer = await client.post(URL, json=body, headers=headers)
            calls += 1
            if answer.status_code != 200:
                say(f"Google trả {answer.status_code}, dừng: {answer.text[:300]}")
                break
            found = answer.json().get("places", [])
            now = time.time()
            for place in found:
                data["places"][place["id"]] = entry(place, now)
            full = len(found) >= FULL
            data["cells"][cell.key] = {"full": full, "at": now}
            if full and cell.side > MIN_SIDE_M * 2:
                queue += reversed(cell.split())
            if calls % 25 == 0:
                save(data, path)
                say(f"{calls} lượt, {len(data['places'])} nơi")
            await asyncio.sleep(PAUSE_S)
    finally:
        save(data, path)
    return calls


def match(places: list[dict], google: dict) -> dict[str, tuple[str, float]]:
    """Ghép một-một theo tên giống, cặp gần nhau ghép trước. Trả {id quán: (mã Google, mét)}."""
    buckets: dict[tuple[int, int], list] = defaultdict(list)
    step = 0.006  # khoảng 600 m, nên chỉ cần xét 9 ô quanh quán
    for pid, g in google.items():
        if g["lat"] is not None and g["name"]:
            buckets[floor(g["lat"] / step), floor(g["lng"] / step)].append(
                (pid, g, words(g["name"]))
            )
    pairs = []
    for p in places:
        mine = words(p["name"])
        row, col = floor(p["lat"] / step), floor(p["lng"] / step)
        for dr in (-1, 0, 1):
            for dc in (-1, 0, 1):
                for pid, g, theirs in buckets.get((row + dr, col + dc), ()):
                    far = meters(p["lat"], p["lng"], g["lat"], g["lng"])
                    if far <= MOVED_M and same_name(mine, theirs):
                        # Cùng khoảng cách thì tên giống hơn được ghép trước.
                        pairs.append((far, -len(mine & theirs) / len(mine | theirs), p["id"], pid))
    out: dict[str, tuple[str, float]] = {}
    taken: set[str] = set()
    for far, _, mine_id, pid in sorted(pairs):
        if mine_id not in out and pid not in taken:
            out[mine_id] = (pid, far)
            taken.add(pid)
    return out


VERDICTS = {
    "closed": "Google ghi đã đóng hẳn",
    "paused": "Google ghi tạm đóng",
    "moved": "Cùng tên nhưng cách xa hơn 150 m",
    "ok": "Khớp, đang hoạt động",
    "missing": "Không thấy trên Google (ô đã rà hết)",
    "unchecked": "Chưa rà tới",
}


def verdicts(places: list[dict], data: dict, leaves: list[Cell]) -> list[dict]:
    pairs = match(places, data["places"])
    out = []
    for p in places:
        found = pairs.get(p["id"])
        row = {"id": p["id"], "name": p["name"], "address": p.get("address")}
        if found is None:
            seen = covered((p["lat"], p["lng"]), leaves, data["cells"])
            out.append(row | {"verdict": "missing" if seen else "unchecked"})
            continue
        pid, far = found
        g = data["places"][pid]
        if g["business"] == "CLOSED_PERMANENTLY":
            verdict = "closed"
        elif g["business"] == "CLOSED_TEMPORARILY":
            verdict = "paused"
        else:
            verdict = "moved" if far > SAME_M else "ok"
        out.append(
            row
            | {
                "verdict": verdict,
                "meters": round(far),
                "google_id": pid,
                "google_name": g["name"],
                "google_address": g["address"],
                "uri": g["uri"],
            }
        )
    return out


def report(rows: list[dict], data: dict) -> str:
    counts = Counter(r["verdict"] for r in rows)
    matched = {r["google_id"] for r in rows if "google_id" in r}
    new = [
        g
        for pid, g in data["places"].items()
        if pid not in matched and g["business"] != "CLOSED_PERMANENTLY"
    ]
    lines = [
        "# Đối chiếu quán ăn, cafe với Google Maps",
        "",
        "Chưa sửa gì trong database. Dữ liệu Google trong báo cáo này chỉ được giữ 30 ngày.",
        "",
        "| Kết quả | Số quán |",
        "| --- | --- |",
        *(f"| {label} | {counts[key]} |" for key, label in VERDICTS.items()),
        f"| Trên Google mà app chưa có | {len(new)} |",
        "",
        '"Không thấy" chưa chắc là quán không còn: Google có thể xếp loại khác (bar, tiệm bánh)',
        "hoặc ghi tên khác hẳn.",
    ]
    for key in ("closed", "paused", "moved", "missing"):
        picked = [r for r in rows if r["verdict"] == key]
        if not picked:
            continue
        lines += ["", f"## {VERDICTS[key]} ({len(picked)})", ""]
        for r in picked[:300]:
            extra = f" → {r['google_name']}, {r['meters']} m, {r['uri']}" if "meters" in r else ""
            lines.append(f"- `{r['id']}` {r['name']} ({r['address'] or 'chưa có địa chỉ'}){extra}")
        if len(picked) > 300:
            lines.append(f"- … còn {len(picked) - 300} quán, xem data-cache/google/result.json")
    return "\n".join(lines) + "\n"


async def our_places() -> list[dict]:
    query = text(
        "SELECT id::text AS id, name, address, ST_Y(geom::geometry) AS lat,"
        " ST_X(geom::geometry) AS lng FROM places"
        " WHERE status = 'open' AND category IN ('restaurant', 'cafe')"
    )
    async with SessionLocal() as db:
        rows = [dict(r) for r in (await db.execute(query)).mappings()]
    await engine.dispose()
    return rows


async def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("step", choices=("plan", "fetch", "report"))
    parser.add_argument("--max-calls", type=int, help="trần số lượt gọi, bắt buộc với fetch")
    parser.add_argument("--hours", action="store_true", help="lấy cả giờ mở cửa")
    args = parser.parse_args()
    if args.step == "fetch" and not args.max_calls:
        sys.exit("fetch cần --max-calls để chặn chi phí.")
    guard()
    places = await our_places()
    data = load()
    if STORE.exists():
        save(data)  # ghi lại ngay để bản quá hạn mất khỏi đĩa
    if not data.get("grid"):
        cells = grid([(p["lat"], p["lng"]) for p in places])
        data["grid"] = [[c.west, c.south, c.east, c.north] for c in cells]
    leaves = [Cell(*c) for c in data["grid"]]
    todo = pending(leaves, data["cells"])
    tier = "enterprise" if args.hours else "pro"
    price, free = PRICE[tier]
    say(f"{len(places)} quán đang mở; {len(leaves)} ô ban đầu, còn {len(todo)} ô chờ hỏi.")
    if args.step == "plan":
        say(
            f"Ít nhất {len(todo)} lượt; ô trả đủ 20 nơi sẽ chia bốn nên thực tế có thể gấp 2 đến 3."
        )
        for label, (usd, quota) in PRICE.items():
            cost = [max(0, n - quota) * usd / 1000 for n in (len(todo), len(todo) * 3)]
            say(
                f"  bậc {label}: khoảng {cost[0]:.0f} đến {cost[1]:.0f} USD (miễn phí {quota} lượt)"
            )
        return
    if args.step == "fetch":
        if not settings.google_maps_api_key:
            sys.exit("Chưa có GOOGLE_MAPS_API_KEY trong .env.")
        say(f"Bậc {tier}: {price} USD/1000 lượt sau {free} lượt miễn phí mỗi tháng.")
        async with httpx.AsyncClient(timeout=30) as client:
            calls = await fetch(
                client, settings.google_maps_api_key, data, todo, args.max_calls, args.hours
            )
        left = len(pending(leaves, data["cells"]))
        say(f"Đã gọi {calls} lượt, đang giữ {len(data['places'])} nơi, còn {left} ô.")
        return
    if not data["places"]:
        sys.exit("Chưa có dữ liệu Google (hoặc đã quá 30 ngày): chạy fetch trước.")
    rows = verdicts(places, data, leaves)
    RESULT.write_text(json.dumps(rows, ensure_ascii=False), encoding="utf-8")
    REPORT.parent.mkdir(parents=True, exist_ok=True)
    REPORT.write_text(report(rows, data), encoding="utf-8")
    for key, count in Counter(r["verdict"] for r in rows).most_common():
        say(f"{VERDICTS[key]}: {count}")
    say(f"Báo cáo: {REPORT}")


if __name__ == "__main__":
    asyncio.run(main())
