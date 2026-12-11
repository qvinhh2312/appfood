"""Rà với Google Maps: chia ô, dừng đúng trần, xoá bản quá hạn, đối chiếu. Không gọi mạng."""

import asyncio
import json

import httpx

from app.jobs import google_check as gc

HERE = (21.030000, 105.800000)


def place(pid, name, lat=HERE[0], lng=HERE[1], business="OPERATIONAL"):
    return {
        "id": pid,
        "displayName": {"text": name},
        "location": {"latitude": lat, "longitude": lng},
        "businessStatus": business,
    }


def run(handler, data, todo, max_calls, tmp_path, hours=False):
    async def go():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            return await gc.fetch(
                client, "k", data, todo, max_calls, hours, path=tmp_path / "s.json"
            )

    gc.PAUSE_S = 0
    return asyncio.run(go())


def leaf():
    return gc.grid([HERE])


def test_grid_covers_every_place_with_few_cells():
    spread = [(HERE[0] + i * 0.0007, HERE[1] + (i % 7) * 0.0007) for i in range(100)]
    spread += [HERE] * 30  # nhiều quán trùng đúng một điểm
    many = gc.grid(spread)
    assert all(any(c.holds(p) for c in many) for p in spread)
    assert len(many) < len(spread) / 4
    cells = leaf()
    assert len(cells) == 1
    cell = cells[0]
    assert cell.holds(HERE) and cell.side <= gc.START_SIDE_M
    assert cell.radius >= gc.meters(*cell.center, cell.south, cell.west)


def test_full_cell_is_split_and_budget_is_respected(tmp_path):
    seen = []

    def handler(request):
        seen.append(request)
        count = gc.FULL if len(seen) == 1 else 1
        return httpx.Response(200, json={"places": [place(f"g{i}", "Phở") for i in range(count)]})

    data = {"cells": {}, "places": {}}
    cells = leaf()
    assert run(handler, data, cells, 3, tmp_path) == 3
    assert len(gc.pending(cells, data["cells"])) == 2  # 4 ô con, đã hỏi 2
    assert "regularOpeningHours" not in seen[0].headers["X-Goog-FieldMask"]
    assert not gc.covered(HERE, cells, {})
    # Chạy tiếp thì hỏi nốt, không hỏi lại ô đã hỏi.
    assert run(handler, data, gc.pending(cells, data["cells"]), 99, tmp_path) == 2
    assert gc.pending(cells, data["cells"]) == []
    assert gc.covered(HERE, cells, data["cells"])


def test_error_stops_at_once(tmp_path):
    calls = []

    def handler(request):
        calls.append(request)
        return httpx.Response(403, json={"error": "key"})

    data = {"cells": {}, "places": {}}
    cells = leaf()[0].split()
    assert run(handler, data, cells, 10, tmp_path) == 1
    assert len(calls) == 1 and data["cells"] == {}


def test_entries_older_than_30_days_are_dropped(tmp_path):
    path = tmp_path / "s.json"
    now = 1_000_000_000.0
    old = now - 31 * 86400
    path.write_text(
        json.dumps({"cells": {"a": {"at": old}}, "places": {"x": {"at": old}, "y": {"at": now}}}),
        encoding="utf-8",
    )
    data = gc.load(path, now)
    assert data["cells"] == {} and list(data["places"]) == ["y"]


def test_verdicts():
    def mine(pid, name, lat=HERE[0]):
        return {"id": pid, "name": name, "address": None, "lat": lat, "lng": HERE[1]}

    ours = [
        mine("ok", "Phở Thìn"),
        mine("closed", "Bún chả Hương Liên"),
        mine("moved", "Cafe Giảng", HERE[0] + 0.003),  # khoảng 330 m
        mine("gone", "Xôi Yến"),
        mine("far", "Chè Bà Thìn", 21.10),
    ]
    google = {
        "g1": gc.entry(place("g1", "Quán Phở Thìn"), 0),
        "g2": gc.entry(place("g2", "Bún Chả Hương Liên", business="CLOSED_PERMANENTLY"), 0),
        "g3": gc.entry(place("g3", "Giảng Cafe"), 0),
        "g4": gc.entry(place("g4", "Lẩu Đức Trọc"), 0),
    }
    cells = gc.grid([(p["lat"], p["lng"]) for p in ours])
    done = {c.key: {"full": False, "at": 0} for c in cells if c.holds(HERE)}
    data = {"cells": done, "places": google}
    rows = {r["id"]: r for r in gc.verdicts(ours, data, cells)}
    assert [rows[k]["verdict"] for k in ("ok", "closed", "moved", "gone", "far")] == [
        "ok",
        "closed",
        "moved",
        "missing",
        "unchecked",
    ]
    text = gc.report(list(rows.values()), data)
    assert "| Trên Google mà app chưa có | 1 |" in text
