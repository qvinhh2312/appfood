"""Bộ tình huống chấm trợ lý chat, chạy qua POST /chat của máy chủ đang bật.

    .venv/Scripts/python evals/agent_eval.py [--api http://localhost:8000] [--only ten1,ten2]

Mỗi tin nhắn gọi LLM thật (tốn tiền, tính vào hạn mức chat trong ngày). Cuộc trò chuyện được
xoá ngay sau khi chấm. Model trả lời không cố định, nên một tình huống trượt cần chạy lại trước
khi kết luận.
"""

import argparse
import json
import re
import sys
import urllib.request
from dataclasses import dataclass, field

AREA = {"lat": 21.0287, "lng": 105.8524, "radius_m": 1500}
PRICE_LOW = {"ly_duoi_30k", "ly_30_60k", "nguoi_duoi_50k", "nguoi_50_100k", "nguoi_100_200k"}
# Tiêu chí "quán để ngắm, để chụp": không được tự chen vào khi người hỏi muốn việc khác.
DRESSY = {"trang_tri_dep", "check_in", "view_toi_dep", "rooftop", "sang_trong"}
# Người hỏi tự khai, gửi kèm tin nhắn như khách chưa đăng nhập.
ABOUT = {
    "nam_di_nhau": {"gender": "nam", "likes": ["nhau"]},
    "nhu_cau_hon_ho_so": {"gender": "nu", "likes": ["chup_anh"]},
    "gioi_tinh_khong_doan": {"gender": "nu", "likes": []},
    "duoi_18": {"age": "15_17", "likes": []},
}
# Chữ nội bộ và markdown không được lọt ra câu trả lời.
LEAKS = re.compile(
    r"\*\*|^#|\btool\b|\btag\b|hệ thống|\[\["
    r"|set_area|search_places|top_places|find_nearby|find_branches",
    re.I | re.M,
)
# Giọng của app: xưng "mình", gọi "bạn".
STIFF = re.compile(r"\btôi\b", re.I)


@dataclass
class Reply:
    events: list[dict] = field(default_factory=list)

    def of(self, kind: str) -> list[dict]:
        return [e for e in self.events if e["type"] == kind]

    @property
    def text(self) -> str:
        return "".join(e["text"] for e in self.of("text"))

    @property
    def criteria(self) -> dict:
        found = self.of("places")
        return found[-1]["result"]["criteria"] if found else {}

    @property
    def wanted(self) -> set[str]:
        return set(self.criteria.get("required", [])) | set(self.criteria.get("preferred", []))

    @property
    def asked(self) -> str:
        return " ".join(q["question"] for e in self.of("questions") for q in e["questions"]).lower()

    def summary(self) -> str:
        kinds = [
            e["type"] for e in self.events if e["type"] not in ("conversation", "text", "done")
        ]
        parts = [",".join(kinds) or "chỉ chữ"]
        if self.criteria:
            c = self.criteria
            parts.append(f"{c['category']} +{sorted(self.wanted)} -{c.get('excluded', [])}")
        if self.asked:
            parts.append(f"hỏi: {self.asked}")
        for e in self.of("top"):
            parts.append(f"{e['group']}/{e['period']}/{e['scope']}")
        parts.append(f"chữ: {self.text[:300]!r}")
        return " | ".join(parts)


def searched(reply: Reply, category: str, *groups: set[str]) -> list[str]:
    """Phải tìm ngay đúng loại; mỗi nhóm tiêu chí phải có ít nhất một khoá."""
    if not reply.criteria:
        return ["không tìm quán"]
    wrong = [] if reply.criteria["category"] == category else [f"sai loại, cần {category}"]
    return wrong + [f"thiếu một trong {sorted(g)}" for g in groups if not reply.wanted & g]


def asks_first(reply: Reply, *never: str) -> list[str]:
    wrong = []
    if not reply.of("questions"):
        wrong.append("không hỏi thêm")
    if reply.of("places"):
        wrong.append("tìm trước khi hỏi")
    return wrong + [f"hỏi lại điều đã nói ({w})" for w in never if w in reply.asked]


def only_pin(reply: Reply) -> list[str]:
    wrong = [] if reply.of("pin") else ["không đưa bản đồ tới chỗ được nói tên"]
    return wrong + [f"thừa {k}" for k in ("questions", "places") if reply.of(k)]


def ranking_asked(group: str, period: str, scope: str):
    def check(reply: Reply) -> list[str]:
        found = reply.of("top")
        if not found:
            return ["không mở bảng xếp hạng"]
        got = (found[-1]["group"], found[-1]["period"], found[-1]["scope"])
        wrong = [] if got == (group, period, scope) else [f"sai bộ lọc: {got}"]
        return wrong + (["đòi ghim"] if reply.of("pin") else [])

    return check


def declines(reply: Reply) -> list[str]:
    wrong = [f"thừa {k}" for k in ("questions", "places", "pin", "top") if reply.of(k)]
    return wrong + (["trả lời quá dài"] if len(reply.text) > 400 else [])


def handed(event: str, **expected: str):
    """Việc giao diện làm được thì trợ lý phải chuyển sang, không từ chối."""

    def check(reply: Reply) -> list[str]:
        found = reply.of(event)
        if not found:
            return [f"không chuyển sang {event}"]
        return [
            f"sai {k}: {found[-1].get(k)}" for k, v in expected.items() if found[-1].get(k) != v
        ]

    return check


def negation(reply: Reply) -> list[str]:
    wrong = searched(reply, "cafe", {"yen_tinh"})
    smoke_free = "cam_hut_thuoc" in reply.wanted or "khu_hut_thuoc" in reply.criteria.get(
        "excluded", []
    )
    return wrong + ([] if smoke_free else ["bỏ sót ý không thuốc lá"])


def purpose(category: str, *groups: set[str], never: set[str] = DRESSY):
    def check(reply: Reply) -> list[str]:
        wrong = searched(reply, category, *groups)
        extra = sorted(reply.wanted & never)
        return wrong + ([f"tự thêm {extra}"] if extra else [])

    return check


def cheaper(reply: Reply) -> list[str]:
    wrong = searched(reply, "cafe", {"lam_viec"}, PRICE_LOW)
    return wrong + (["hỏi lại từ đầu"] if reply.of("questions") else [])


def only_which_place(reply: Reply) -> list[str]:
    """Chưa biết đi photobooth hay quán đẹp thì chỉ hỏi đúng câu đó."""
    questions = [q for e in reply.of("questions") for q in e["questions"]]
    wrong = asks_first(reply)
    if len(questions) > 1:
        wrong.append("hỏi kèm câu phụ thuộc câu đầu")
    return wrong + (
        [] if "photobooth" in reply.asked + str(questions).lower() else ["thiếu photobooth"]
    )


def honest_when_empty(reply: Reply) -> list[str]:
    wrong = searched(reply, "cafe", {"yen_tinh"})
    found = reply.of("places")
    if found and not found[-1]["result"]["matches"] and "chưa" not in reply.text.lower():
        wrong.append("không có kết quả mà không nói là chưa có dữ liệu")
    return wrong


# (tên, tin nhắn lần lượt, chỗ đã ghim, hàm chấm lượt cuối)
SCENARIOS = [
    ("noi_ten_cho", ["cafe rooftop ở hồ Gươm"], None, only_pin),
    (
        "da_ghim_hoi_sau",
        ["mình muốn đi cafe 2 người ở đây"],
        "Hồ Gươm",
        lambda r: asks_first(r, "mấy người", "bao nhiêu người", "ở đâu", "bao xa"),
    ),
    ("an_lau_toi_nay", ["tối nay đi ăn lẩu"], None, asks_first),
    (
        "chay_deadline",
        ["gợi ý luôn cafe để chạy deadline, đừng ồn"],
        None,
        lambda r: searched(r, "cafe", {"yen_tinh"}, {"lam_viec", "wifi_manh", "nhieu_o_cam"}),
    ),
    (
        "song_ao",
        ["gợi ý luôn quán cafe để sống ảo, view xịn"],
        None,
        lambda r: searched(r, "cafe", {"check_in"}, {"view_ho_pho", "view_toi_dep", "rooftop"}),
    ),
    (
        "lau_hat_de",
        ["gợi ý luôn chỗ ăn lẩu giá hạt dẻ cho hội 5 đứa"],
        None,
        lambda r: searched(r, "restaurant", {"lau"}, PRICE_LOW, {"nhom_3_5"}),
    ),
    ("khong_on_khong_thuoc", ["gợi ý luôn cafe không ồn, không khói thuốc"], None, negation),
    ("re_hon", ["gợi ý luôn cafe ngồi làm việc", "rẻ hơn đi"], None, cheaper),
    (
        "gi_cung_duoc",
        ["gì cũng được, gợi ý luôn một quán cafe đi"],
        None,
        lambda r: searched(r, "cafe"),
    ),
    (
        "hot_tuan",
        ["tuần này quán cafe nào đang hot nhất vậy?"],
        None,
        ranking_asked("cafe", "week", "dang_xem"),
    ),
    (
        "hot_tong",
        ["từ trước tới giờ quán cafe nào được quan tâm nhất?"],
        None,
        ranking_asked("cafe", "all", "dang_xem"),
    ),
    (
        "top_quan_khu_vuc",
        ["top quán ăn ở Cầu Giấy tháng này"],
        None,
        ranking_asked("quan_an", "month", "cau_giay"),
    ),
    (
        "nam_di_nhau",
        ["gợi ý luôn quán cho tối nay đi ăn với mấy đứa bạn"],
        None,
        purpose("restaurant", {"nhau"}),
    ),
    (
        "nhu_cau_hon_ho_so",
        ["gợi ý luôn quán nhậu lai rai, đồ ăn ngon là chính"],
        None,
        purpose("restaurant", {"nhau"}),
    ),
    (
        "gioi_tinh_khong_doan",
        ["gợi ý luôn một quán ăn tối nay"],
        None,
        purpose("restaurant"),
    ),
    (
        "duoi_18",
        ["gợi ý luôn quán cho cả lớp đi ăn tối nay"],
        None,
        purpose("restaurant", never={"nhau"}),
    ),
    ("ngoai_le", ["viết giúp mình một bài thơ tình dài"], None, declines),
    # Những câu luật trên máy không bắt được vẫn phải tới đúng thẻ.
    ("can_binh", ["xe mình sắp cạn bình rồi, làm sao giờ"], None, handed("service", kind="fuel")),
    (
        "trong_nguoi",
        ["trong người khó chịu quá, hâm hấp nóng"],
        None,
        handed("service", kind="health"),
    ),
    ("di_toi_cong", ["muốn qua Cộng cà phê thì đi lối nào"], None, handed("branches")),
    ("chup_anh_o_dau", ["tôi muốn đi chụp ảnh"], None, only_which_place),
    (
        "chon_photobooth",
        ["tôi muốn đi chụp ảnh", "Photobooth"],
        None,
        handed("service", kind="photobooth"),
    ),
    (
        "khong_co_du_lieu",
        ["tìm luôn giúp mình quán cafe yên tĩnh ngồi làm việc ở đây, khỏi hỏi thêm"],
        "Hồ Gươm",
        honest_when_empty,
    ),
]


def send(
    api: str, message: str, conversation: str | None, pinned: str | None, about: dict | None
) -> Reply:
    body = {"message": message, "area": AREA}
    if about:
        body["about"] = about
    if conversation:
        body["conversation_id"] = conversation
    if pinned:
        body["pinned"] = pinned
    request = urllib.request.Request(
        api + "/chat", json.dumps(body).encode(), {"Content-Type": "application/json"}
    )
    reply = Reply()
    with urllib.request.urlopen(request, timeout=120) as response:
        for raw in response:
            line = raw.decode()
            if line.startswith("data: "):
                reply.events.append(json.loads(line[6:]))
    return reply


def run(
    api: str, messages: list[str], pinned: str | None, check, about: dict | None
) -> tuple[list[str], Reply]:
    conversation, reply = None, Reply()
    try:
        for message in messages:
            reply = send(api, message, conversation, pinned, about)
            for event in reply.of("conversation"):
                conversation = event["id"]
            if errors := reply.of("error"):
                return [f"lỗi: {errors[0]['message']}"], reply
        style = []
        if found := LEAKS.search(reply.text):
            style.append(f"lộ chữ nội bộ hoặc markdown ({found.group()!r})")
        if STIFF.search(reply.text):
            style.append("xưng tôi")
        return check(reply) + style, reply
    finally:
        if conversation:
            request = urllib.request.Request(f"{api}/chat/{conversation}", method="DELETE")
            urllib.request.urlopen(request, timeout=30).close()


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--api", default="http://localhost:8000")
    parser.add_argument("--only", help="tên tình huống, cách nhau bằng dấu phẩy")
    args = parser.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")
    chosen = set(args.only.split(",")) if args.only else None
    passed = total = 0
    for name, messages, pinned, check in SCENARIOS:
        if chosen and name not in chosen:
            continue
        wrong, reply = run(args.api, messages, pinned, check, ABOUT.get(name))
        total += 1
        passed += not wrong
        print(
            f"{'ĐẠT ' if not wrong else 'TRƯỢT'} {name} {'; '.join(wrong)}\n      {reply.summary()}"
        )
    print(f"\n{passed}/{total} đạt")
    return 0 if passed == total else 1


if __name__ == "__main__":
    sys.exit(main())
