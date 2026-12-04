"""Chấm ô tìm kiếm trên bộ 50 truy vấn (docs/danh-gia-tim-kiem.md).

    .venv/Scripts/python evals/search_eval.py [--api http://127.0.0.1:8000] [--out ket-qua.json]

Truy vấn có "names" tự chấm theo tên quán. Truy vấn còn lại cần người chấm: ghi vào
evals/search_labels.json dạng {"q38": {"<place_id>": 1, "<place_id>": 0}}. Chưa chấm đủ 5 kết quả
đầu thì truy vấn đó không tính vào Precision@5. Không gọi LLM.
"""

import argparse
import json
import re
import sys
import time
import unicodedata
import urllib.parse
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
TOP = 5


def _lower(text: str) -> str:
    return unicodedata.normalize("NFC", text).lower()


def fold(text: str) -> str:
    plain = unicodedata.normalize("NFD", _lower(text))
    return "".join(c for c in plain if not unicodedata.combining(c)).replace("đ", "d")


def _has(text: str, phrase: str) -> bool:
    return re.search(rf"(?<!\w){re.escape(phrase)}(?!\w)", text) is not None


def named(name: str, phrases: list[str]) -> bool:
    """Tên quán có nhắc đúng món. Tên có dấu phải khớp cả dấu (phở khác phố); tên viết không dấu
    thì so không dấu."""
    name = _lower(name)
    unmarked = fold(name) == name
    return any(_has(name, _lower(p)) or (unmarked and _has(name, fold(p))) for p in phrases)


def judge(query: dict, places: list[dict], labels: dict) -> float | None:
    """Precision@5. Không có kết quả là 0. None khi chưa ai chấm đủ."""
    top = places[:TOP]
    if not top:
        return 0.0
    marked = labels.get(query["id"], {})
    if "names" in query:
        good = [marked.get(p["id"], int(named(p["name"], query["names"]))) for p in top]
    elif all(p["id"] in marked for p in top):
        good = [marked[p["id"]] for p in top]
    else:
        return None
    # Chia cho số kết quả có được, tối đa 5: khu chỉ có 2 quán đúng thì không bị phạt.
    return sum(good) / len(top)


def percentile(values: list[float], share: float) -> float:
    ordered = sorted(values)
    return ordered[min(len(ordered) - 1, round(share * (len(ordered) - 1)))]


def mean(values: list[float]) -> float | None:
    return sum(values) / len(values) if values else None


def show(value: float | None) -> str:
    return "  -  " if value is None else f"{value:.2f}"


def fetch(api: str, area: dict, text: str, legacy: bool) -> tuple[list[dict], float]:
    where = {k: area[k] for k in ("lat", "lng", "radius_m")}
    if legacy:  # đường cũ chỉ so tên, giữ lại để so với baseline
        params = urllib.parse.urlencode(where | {"q": text, "limit": TOP})
        request = urllib.request.Request(
            f"{api}/places/search?{params}", headers={"User-Agent": "search-eval"}
        )
    else:
        request = urllib.request.Request(
            f"{api}/search",
            data=json.dumps({"area": where, "q": text, "limit": TOP}).encode(),
            headers={"User-Agent": "search-eval", "Content-Type": "application/json"},
        )
    started = time.perf_counter()
    with urllib.request.urlopen(request, timeout=30) as response:
        found = json.load(response)["places"]
    return found, (time.perf_counter() - started) * 1000


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--api", default="http://127.0.0.1:8000")
    parser.add_argument("--out")
    parser.add_argument("--legacy", action="store_true")
    args = parser.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")
    suite = json.loads((HERE / "search_queries.json").read_text(encoding="utf-8"))
    labels_file = HERE / "search_labels.json"
    labels = json.loads(labels_file.read_text(encoding="utf-8")) if labels_file.exists() else {}

    rows = []
    for query in suite["queries"]:
        places, ms = fetch(args.api, suite["area"], query["q"], args.legacy)
        score = judge(query, places, labels)
        rows.append(
            query
            | {"found": len(places), "p5": score, "ms": round(ms)}
            | {"top": [{"id": p["id"], "name": p["name"]} for p in places]}
        )
        print(f"{query['id']} {show(score)} {len(places)} {query['group']:10} {query['q']}")

    print("\nnhóm        câu  trống  P@5 (số câu chấm được)")
    for group in dict.fromkeys(r["group"] for r in rows):
        mine = [r for r in rows if r["group"] == group]
        scored = [r["p5"] for r in mine if r["p5"] is not None]
        empty = sum(not r["found"] for r in mine)
        print(f"{group:10} {len(mine):4} {empty:6}  {show(mean(scored))} ({len(scored)})")
    scored = [r["p5"] for r in rows if r["p5"] is not None]
    judged_by_name = [r["p5"] for r in rows if "names" in r]
    empty = sum(not r["found"] for r in rows)
    print(f"\nKhông có kết quả: {empty}/{len(rows)} ({empty / len(rows):.0%})")
    print(f"P@5 trên {len(scored)} câu chấm được: {show(mean(scored))}")
    print(f"P@5 trên {len(judged_by_name)} câu chấm theo tên: {show(mean(judged_by_name))}")
    times = [r["ms"] for r in rows]
    print(f"Thời gian: p50 {percentile(times, 0.5)} ms, p95 {percentile(times, 0.95)} ms")
    if args.out:
        Path(args.out).write_text(json.dumps(rows, ensure_ascii=False, indent=1), "utf-8")


if __name__ == "__main__":
    main()
