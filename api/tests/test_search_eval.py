"""Cách chấm của bộ truy vấn tìm kiếm."""

import json
from pathlib import Path

from evals.search_eval import fold, judge, named

SUITE = json.loads(
    (Path(__file__).resolve().parents[1] / "evals" / "search_queries.json").read_text("utf-8")
)


def test_suite_has_fifty_queries_with_a_way_to_judge_each():
    queries = SUITE["queries"]
    assert len(queries) == len({q["id"] for q in queries}) == len({q["q"] for q in queries}) == 50
    assert all(("names" in q) != ("note" in q) for q in queries)
    asked = {q["q"] for q in queries}
    for required in [
        "bún chả gần đây",
        "bun cha",
        "cafe yên tĩnh",
        "cafe làm việc có ổ điện",
        "quán ăn dưới 100k",
        "quán mở cửa sau 22h",
        "nhà hàng hẹn hò",
    ]:
        assert required in asked


def test_a_street_is_not_noodle_soup():
    assert named("Phở Bò Nam Định", ["phở"])
    assert not named("Cafe Phố Cổ", ["phở"])
    assert not named("Cà Phê Trung Hiếu", ["cà phê trứng"])
    assert named("Pho Bo 111", ["phở bò"])  # tên viết không dấu
    assert not named("Lahata Restaurant", ["aha"])
    assert fold("Bún Đậu") == "bun dau"


def test_precision_waits_for_a_human_where_names_cannot_tell():
    places = [{"id": "a", "name": "Bún Chả 25"}, {"id": "b", "name": "Cơm"}]
    assert judge({"id": "q1", "names": ["bún chả"]}, places, {}) == 0.5
    assert judge({"id": "q2", "note": "yên tĩnh"}, places, {}) is None
    assert judge({"id": "q2", "note": "yên tĩnh"}, places, {"q2": {"a": 1, "b": 1}}) == 1.0
    assert judge({"id": "q2", "note": "yên tĩnh"}, [], {}) == 0.0
