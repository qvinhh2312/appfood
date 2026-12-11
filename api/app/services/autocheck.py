"""Chấm độ tin cậy của một quán từ nhiều nguồn, để máy kiểm thay người phần chắc chắn.

Chỉ kiểm phần máy kiểm được: quán còn tồn tại, tên, loại, toạ độ có khớp địa chỉ. Giờ mở cửa và
đặc điểm (tag) KHÔNG được kiểm ở đây: vẫn cần người. "Khớp" không phải "người đã kiểm": không ghi
vào verified_at, trang quán không hiện "Đã kiểm" vì máy.

Phần này không đọc database hay mạng; app/jobs/auto_verify.py gom tín hiệu rồi gọi `judge`.
"""

import re
from dataclasses import asdict, dataclass, field
from typing import Literal

from app.jobs.import_overture import fold

Level = Literal["ok", "warn", "fail", "info"]
Status = Literal["ok", "review", "conflict"]

OK_SCORE = 45  # điểm tối thiểu để máy coi là khớp, cùng các điều kiện trong judge
NEAR_STREET_M = 250  # GPS và cách ghi số nhà trong ngõ lệch vài trăm mét
FAR_STREET_M = 1000  # xa hơn thì toạ độ hoặc địa chỉ sai
AGREE_M = 60  # hai nguồn đặt quán cách nhau tới mức này là cùng chỗ
SURE = 0.8  # độ tin cậy Overture từ mức này thì coi là có bằng chứng quán còn đó

# Chữ đầu địa chỉ trước tên phố.
_PREFIX = re.compile(
    r"^(?:so nha|so|sn|nha|kiot|ki ot|lo|toa|tang|can|shop|sh|ngach|ngh|ngo|ng|hem|kiet|tt|khu"
    r"|duong|pho|dg|p|d)\.?\s+"
)
_HOUSE = re.compile(r"^[\w/.-]*\d[\w/.-]*\s+")  # 12, 12A, 46/22, 110C19, 2-4
_ROAD_WORDS = re.compile(r"^(?:pho|duong|ngo|ngach|hem|dai lo|p|d|dg)\.?\s+")
# Cắt trước phường, quận... So trên chữ CÓ dấu: bỏ dấu thì "quận" trùng "Lạc Long Quân".
_CUT = re.compile(
    r"(?<!\w)(phường|quận|huyện|thị xã|thị trấn|ward|district|hà nội|ha noi|hanoi|hn|tp\."
    r"|thành phố)(?!\w)"
)

# Tên cho thấy không phải nơi ăn uống, hoặc dính số điện thoại.
_PHONE = re.compile(r"(\+84|\b0)([ .-]?\d){8,10}\b")
_NOT_FOOD = re.compile(
    r"\b(rem|cua luoi|laptop|dien thoai|do da|2hand|thue xe|cho thue|bat dong san"
    r"|noi that|may chieu|may tinh|thoi trang|giay dep|tui xach|my pham|tham my|massage|spa"
    r"|cong ty|vat tu|thiet bi|phu tung|du hoc|bao hiem|day them|gia su|anh ngu|nail)\b"
)
_SAYS_CAFE = re.compile(r"\b(cafe|caphe|ca phe|coffee|tra sua|milk tea|tea)\b")
_SAYS_FOOD = re.compile(
    r"^(pho|bun|com|mien|lau|nha hang|quan an|banh mi|banh cuon|chao|xoi|oc|nuong|buffet)\b"
)

# Loại bên nguồn ngoài, quy về loại của app. Không có trong bảng thì không so.
OVERTURE_KIND = {
    "restaurant": "restaurant",
    "fast_food_restaurant": "restaurant",
    "casual_eatery": "restaurant",
    "bakery": "restaurant",
    "cafe": "cafe",
    "coffee_shop": "cafe",
    "tea_room": "cafe",
    "bubble_tea_shop": "cafe",
    "juice_bar": "cafe",
    "convenience_store": "convenience",
    "gas_station": "fuel",
    "pharmacy_and_drug_store": "pharmacy",
    "hospital": "hospital",
}
OSM_KIND = {
    "restaurant": "restaurant",
    "fast_food": "restaurant",
    "food_court": "restaurant",
    "cafe": "cafe",
    "ice_cream": "cafe",
    "convenience": "convenience",
    "supermarket": "convenience",
    "fuel": "fuel",
    "pharmacy": "pharmacy",
    "hospital": "hospital",
}


def street_key(name: str) -> str:
    """'Phố Nguyễn Hữu Huân' -> 'nguyen huu huan'."""
    plain = re.sub(r"\s+", " ", fold(name).replace(".", ". ")).strip()
    return _ROAD_WORDS.sub("", plain).strip()


def address_street(address: str | None, known: set[str]) -> str | None:
    """Tên phố trong địa chỉ, chỉ khi trùng một phố có trên bản đồ. Không đoán."""
    if not address:
        return None
    head = _CUT.split(address.lower())[0]
    # "19, Đỗ Quang": số nhà đứng riêng một đoạn thì xem cả đoạn sau.
    segments = [seg for seg in re.split(r"[,;\n(]", fold(head)) if seg.strip()][:2]
    found = None
    for segment in segments:
        segment = re.sub(r"/(?=[a-z])", " ", segment)  # "132/Hoàng Tăng Bí"
        segment = re.sub(r"\s+", " ", segment.replace(".", ". ").replace("-", " - ")).strip()
        for part in [segment, *segment.split(" - ")]:
            text = part.strip()
            # Bóc dần "số 12", "ngõ 34", "p."; thử ở mỗi bước vì tên phố cũng có thể bắt đầu
            # bằng chữ giống tiền tố khi bỏ dấu ("Dương Khuê", "Ngô Gia Tự", "Lò Rèn").
            for _ in range(6):
                words = text.split()
                for size in range(min(len(words), 6), 0, -1):
                    candidate = " ".join(words[:size])
                    if candidate in known and (size >= 2 or len(words) == 1):
                        if found is None or len(candidate) > len(found):
                            found = candidate
                        break
                text = _HOUSE.sub("", _PREFIX.sub("", text + " ", count=1) + " ").strip()
        if found:
            return found
    return found


FOOD_KINDS = ("restaurant", "cafe", "photobooth")


def name_flags(name: str, category: str) -> list[tuple[Level, str]]:
    plain = fold(name)
    flags: list[tuple[Level, str]] = []
    if _PHONE.search(plain):
        flags.append(("fail", "Tên dính số điện thoại"))
    # "sửa chữa" bỏ dấu trùng "sữa chua" nên so trên chữ có dấu.
    food = category in FOOD_KINDS  # "Nhà thuốc và mỹ phẩm", "vật tư xăng dầu" là chuyện thường
    if food and (_NOT_FOOD.search(plain) or "sửa chữa" in name.lower()):
        flags.append(("fail", "Tên có chữ của nơi không bán đồ ăn uống"))
    if category == "restaurant" and _SAYS_CAFE.search(plain) and not _SAYS_FOOD.search(plain):
        flags.append(("warn", "Tên giống quán cafe nhưng đang xếp là quán ăn"))
    if category == "cafe" and _SAYS_FOOD.search(plain):
        flags.append(("warn", "Tên giống quán ăn nhưng đang xếp là cafe"))
    if len(plain) < 3 or plain.isdigit():
        flags.append(("fail", "Tên quá ngắn để là tên quán"))
    return flags


@dataclass
class Match:
    """Cùng quán ở một nguồn khác (hoặc bản mới của chính nguồn đã nhập)."""

    source: str  # tên hiển thị: "OpenStreetMap", "Facebook (qua Overture)"...
    distance: float
    name: str
    kind: str | None  # loại đã quy về loại của app, None = không so được
    closed: bool = False
    # False khi nguồn này gộp chung bản ghi với quán (Foursquare trong cùng bản ghi Overture):
    # chỉ chứng minh quán có thật, không chứng minh toạ độ.
    located: bool = True


@dataclass
class Signals:
    name: str
    category: str
    address: str | None
    imported_from: str  # osm | overture | manual | user
    matches: list[Match] = field(default_factory=list)
    # Riêng quán nhập từ Overture: bản ghi cũ còn trong bản phát hành mới nhất không.
    in_latest: bool | None = None
    osm_gone: bool = False  # quán nhập từ OSM nay không còn trên OSM
    confidence: float | None = None  # độ tin cậy Overture tự tính, 0 đến 1
    # Chỉ lấy từ danh sách cửa hàng trên web của chuỗi: chuỗi có thể chưa gỡ nơi đã đóng.
    chain_only: bool = False
    page_months: float | None = None  # trang Facebook cập nhật cách đây bao nhiêu tháng
    street: str | None = None  # tên phố đọc được trong địa chỉ
    street_m: float | None = None  # toạ độ cách phố đó bao xa
    duplicate: str | None = None  # quán gần giống tên đứng sát
    same_point: int = 0  # số quán khác nằm đúng hệt toạ độ này
    street_words: int = 0  # số chữ của tên phố đọc được, một chữ thì dễ khớp nhầm
    # Chuỗi có danh sách trên web mà không ghi nơi này (app/jobs/import_chains.py).
    unlisted_by: str | None = None
    reports: list[str] = field(default_factory=list)  # lý do báo sai chưa xử lý
    reviews: int = 0  # đánh giá đã duyệt
    mentions: int = 0  # bài viết đã duyệt nhắc tới


@dataclass
class Check:
    key: str
    level: Level
    text: str


@dataclass
class Verdict:
    status: Status
    score: int
    checks: list[Check]
    sources: int = 1  # số nguồn cùng ghi nơi này còn đó

    def checks_json(self) -> list[dict]:
        return [asdict(c) for c in self.checks]


def _km(meters: float) -> str:
    return f"{meters / 1000:.1f} km".replace(".", ",") if meters >= 1000 else f"{round(meters)} m"


def judge(s: Signals) -> Verdict:
    checks: list[Check] = []
    add = lambda key, level, text: checks.append(Check(key, level, text))  # noqa: E731
    exist = place = ident = 0

    # Còn tồn tại không.
    others = [m for m in s.matches if not m.closed]
    if any(m.closed for m in s.matches):
        add("ton_tai", "fail", "Nguồn khác ghi quán đã đóng cửa")
    if others:
        names = ", ".join(sorted({m.source for m in others}))
        add("ton_tai", "ok", f"Có ở nguồn khác: {names}")
        exist += 25
    if s.imported_from == "overture":
        if s.in_latest is False and not others:
            add("ton_tai", "warn", "Không còn trong dữ liệu Overture mới nhất, có thể đã đóng")
        if s.chain_only:
            add(
                "ton_tai", "warn", "Chỉ có danh sách trên web của chuỗi, có thể chưa gỡ nơi đã đóng"
            )
        elif s.confidence is not None:
            pct = round(s.confidence * 100)
            if s.confidence >= SURE:
                add("ton_tai", "ok", f"Overture tin {pct}% là quán có thật")
                exist += 15
            elif s.confidence >= 0.75:
                add("ton_tai", "info", f"Overture tin {pct}% là quán có thật")
                exist += 10
            else:
                add("ton_tai", "warn", f"Overture chỉ tin {pct}% là quán có thật")
                exist += 3
        if s.page_months is not None:
            if s.page_months <= 12:
                exist += 5
            elif s.page_months > 24:
                add("ton_tai", "warn", f"Trang quán không cập nhật {round(s.page_months)} tháng")
    if s.imported_from == "chain" and not others:
        add("ton_tai", "warn", "Chỉ có danh sách trên web của chuỗi, có thể chưa gỡ nơi đã đóng")
    if s.unlisted_by:
        add("ton_tai", "warn", f"Không thấy trong danh sách trên web của {s.unlisted_by}")
    if s.osm_gone and not others:
        add("ton_tai", "warn", "Không còn trên OpenStreetMap, có thể đã đóng")
    if s.reviews:
        add("ton_tai", "ok", f"{s.reviews} đánh giá đã duyệt trong app")
        exist += 10
    if s.mentions:
        add("ton_tai", "ok", f"{s.mentions} bài viết đã duyệt nhắc tới")
        exist += 5

    # Vị trí.
    placed = [m for m in others if m.located]
    if placed:
        nearest = min(m.distance for m in placed)
        if nearest <= AGREE_M:
            add("vi_tri", "ok", f"Nguồn khác đặt quán cách {_km(nearest)}")
            place += 15
        else:
            add("vi_tri", "warn", f"Nguồn khác đặt quán lệch {_km(nearest)}")
            place += 5
    if s.street and s.street_m is not None:
        if s.street_m <= NEAR_STREET_M:
            add("vi_tri", "ok", f"Toạ độ nằm sát phố ghi trong địa chỉ ({_km(s.street_m)})")
            place += 15
        elif s.street_m <= FAR_STREET_M or s.street_words < 2:
            add("vi_tri", "warn", f"Toạ độ cách phố ghi trong địa chỉ {_km(s.street_m)}")
        else:
            add("vi_tri", "fail", f"Toạ độ cách phố ghi trong địa chỉ {_km(s.street_m)}")
    elif s.address:
        add("vi_tri", "info", "Không đọc được tên phố trong địa chỉ để so với bản đồ")
    else:
        add("vi_tri", "info", "Chưa có địa chỉ để so với toạ độ")

    if s.same_point >= 8:  # điểm giữa thành phố hay giữa khu, quán thật không dồn cả vào đó
        add("vi_tri", "fail", f"Toạ độ trùng hệt {s.same_point} quán khác: có lẽ là điểm giữa khu")
        place = 0
    elif s.same_point >= 1:
        add("vi_tri", "warn", f"Toạ độ trùng hệt {s.same_point} quán khác (cùng toà nhà?)")

    # Tên và loại.
    flags = name_flags(s.name, s.category)
    for level, text in flags:
        add("ten", level, text)
    if not flags:
        ident += 10
    kinds = {m.kind for m in others if m.kind}
    if kinds == {s.category}:
        add("loai", "ok", "Nguồn khác cùng xếp loại này")
        ident += 10
    elif kinds and s.category not in kinds:
        add("loai", "warn", "Nguồn khác xếp loại khác")
    elif not flags:
        ident += 5
    if others:
        ident += 10  # cách khớp đã đòi tên giống nhau

    # Từ người dùng và trong dữ liệu.
    for reason in s.reports:
        add("bao_sai", "fail", f"Người dùng báo: {reason}")
    if s.duplicate:
        add("trung", "warn", f"Nghi trùng: {s.duplicate}")

    score = min(exist, 40) + min(place, 30) + min(ident, 30)
    levels = {c.level for c in checks}
    # Khớp khi không có cảnh báo, có bằng chứng quán còn đó và bằng chứng toạ độ đúng chỗ.
    sure = not s.chain_only and (s.confidence or 0) >= SURE
    exists = bool(others) or sure or s.reviews > 0
    located = any(c.key == "vi_tri" and c.level == "ok" for c in checks)
    if "fail" in levels:
        status: Status = "conflict"
    elif "warn" not in levels and exists and located and score >= OK_SCORE:
        status = "ok"
    else:
        status = "review"
    # Bản gốc đã rời nguồn của nó thì không còn tính là một nguồn.
    gone = s.osm_gone or s.in_latest is False
    sources = (0 if gone else 1) + len({m.source for m in others})
    return Verdict(status, score, checks, max(1, sources))
