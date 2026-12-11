import json
import uuid
from types import SimpleNamespace

from shapely import MultiLineString, box

from app.jobs.auto_verify import apply_chain
from app.jobs.import_chains import (
    BRANDS,
    Store,
    clock_hours,
    gs25_page,
    house_index,
    house_key,
    locate,
    reconcile,
)
from app.services.autocheck import Match, Signals, judge

STREETS = {"doi can", "duy tan", "xuan thuy"}
CIRCLE_K = BRANDS[0]


def row(lat, lng, **more):
    base = {
        "id": uuid.uuid4(),
        "source": "osm",
        "source_id": "node/1",
        "name": "Circle K",
        "category": "convenience",
        "address": None,
        "ward": None,
        "status": "open",
        "origin": None,
        "needs_hours": True,
    }
    return SimpleNamespace(**{**base, **more}, lat=lat, lng=lng)


def run(stores, rows):
    city = box(105.0, 20.0, 106.5, 22.0)
    return reconcile(CIRCLE_K, stores, rows, {}, {"doi can": MultiLineString()}, set(), city)


def test_house_number_is_not_floor_or_lane():
    assert house_key("Số 147, Đường Đội Cấn, phường Ba Đình", STREETS) == ("147", "doi can")
    assert house_key("Tầng 1, 128 Xuân Thủy, Hà Nội", STREETS) == ("128", "xuan thuy")
    assert house_key("4 ngõ 36 Duy Tân, Phường Cầu Giấy", STREETS) is None
    assert house_key("Tầng 1 Xuân Thủy", STREETS) is None


def test_position_needs_three_other_records_at_the_same_spot():
    def records(*names):
        return [{"name": n, "address": "147 Đội Cấn", "lat": 21.035, "lng": 105.82} for n in names]

    two = house_index(records("A", "B", "GS25"), STREETS)  # chính GS25 không tự làm chứng
    assert locate("147 Đội Cấn", two, STREETS, r"\bgs ?25\b") is None
    three = house_index(records("A", "B", "C"), STREETS)
    assert locate("147 Đội Cấn", three, STREETS, r"\bgs ?25\b") == (21.035, 105.82)


def test_reconcile_does_not_reload_hidden_or_neighbouring_stores():
    hidden = row(21.0, 105.9, status="closed_perm", source="overture", origin="AllThePlaces")
    stores = [
        Store("1", "92 đường Trâu Quỳ", 21.0, 105.9),  # chính nơi đã ẩn
        Store("2", "94 đường Trâu Quỳ", 21.0003, 105.9),  # sát bên, có thể là một
        Store("3", "1 Đội Cấn", 21.05, 105.8),
        Store("4", "2 Đội Cấn", 21.0502, 105.8),  # sát cửa hàng vừa nhận
    ]
    counts, added, marks, hours, rejected, unlisted, _ = run(stores, [hidden])
    assert [r["source_id"] for r in added] == ["circle-k:3"]
    assert counts["Trong đó đã ẩn vì đóng cửa"] == 1 and not unlisted
    assert {s.ref for s, _ in rejected} == {"2", "4"}
    assert marks == []  # cùng một danh sách thì không phải nguồn thứ hai


def test_reconcile_marks_second_source_and_missing_stores():
    seen = row(21.0, 105.9)
    twin = row(21.0004, 105.9)  # bản ghi trùng: không kết luận là chuỗi đã gỡ
    gone = row(21.1, 105.8)
    *_, marks, hours, _, unlisted, _ = run(
        [Store("1", "1 Đội Cấn", 21.0, 105.9, hours="24/7")], [seen, twin, gone]
    )
    assert unlisted == [gone] and hours == [(seen.id, "24/7")]
    assert {i: m["listed"] for i, m in marks} == {seen.id: True, gone.id: False}


def test_chain_list_counts_once():
    signals = Signals("Circle K", "convenience", None, "osm")
    signals.matches = [Match("AllThePlaces (qua Overture)", 10, "Circle K", "convenience")]
    mark = {"brand": "Circle K", "listed": True, "m": 10}
    apply_chain(
        signals,
        SimpleNamespace(
            source="osm", origin=None, name="Circle K", category="convenience", chain_listed=mark
        ),
    )
    assert [m.source for m in signals.matches] == ["Web của Circle K"]
    assert judge(signals).sources == 2


def test_chain_only_record_is_one_source_and_unlisted_is_warned():
    alone = judge(Signals("Circle K", "convenience", "1 Đội Cấn", "chain"))
    assert alone.sources == 1 and alone.status == "review"
    unlisted = judge(Signals("Circle K", "convenience", None, "osm", unlisted_by="Circle K"))
    assert any("Không thấy trong danh sách" in c.text for c in unlisted.checks)


def test_hours_and_gs25_page():
    assert clock_hours("07:00 - 22:00") == "Mo-Su 07:00-22:00"
    assert clock_hours("24/7") == "24/7"
    assert clock_hours("sáng đến khuya") is None and clock_hours("00:00 - 00:00") is None
    flight = json.dumps('x:{"stores":{"items":[],"hasNext":false}}')
    assert gs25_page(f"<script>self.__next_f.push([1,{flight}])</script>")["items"] == []
