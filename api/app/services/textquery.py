"""Tách câu gõ ở ô tìm thành vị trí, tiêu chí, giá, giờ và phần tên, bằng luật.

Chữ gõ có dấu thì phải khớp cả dấu ("phở" không phải "phố", "cháy" không phải "chay");
gõ không dấu thì so không dấu. Không chắc thì để nguyên làm tên quán.
"""

import re
import unicodedata
from dataclasses import dataclass, field

from app.services.landmarks import fold

RESTAURANT, CAFE = "restaurant", "cafe"

# (cụm chữ, loại quán, tag cho quán ăn, tag cho cafe)
CRITERIA: tuple[tuple[str, str | None, tuple[str, ...], tuple[str, ...]], ...] = (
    ("yên tĩnh", CAFE, (), ("yen_tinh",)),
    ("wifi mạnh", CAFE, (), ("wifi_manh",)),
    ("wifi", CAFE, (), ("wifi_manh",)),
    ("nhiều ổ cắm", CAFE, (), ("nhieu_o_cam",)),
    ("có ổ điện", CAFE, (), ("nhieu_o_cam",)),
    ("có ổ cắm", CAFE, (), ("nhieu_o_cam",)),
    ("ổ điện", CAFE, (), ("nhieu_o_cam",)),
    ("ổ cắm", CAFE, (), ("nhieu_o_cam",)),
    ("làm việc", CAFE, (), ("lam_viec",)),
    ("ngồi học", CAFE, (), ("ngoi_hoc",)),
    ("học bài", CAFE, (), ("ngoi_hoc",)),
    ("ngồi lâu", CAFE, (), ("ngoi_lau",)),
    ("cả buổi", CAFE, (), ("ngoi_lau",)),
    ("ngoài trời", CAFE, (), ("ngoai_troi",)),
    ("sân vườn", CAFE, (), ("san_vuon",)),
    ("rooftop", CAFE, (), ("rooftop",)),
    ("view đẹp", None, ("trang_tri_dep",), ("check_in",)),
    ("chụp ảnh", None, ("trang_tri_dep",), ("check_in",)),
    ("sống ảo", None, ("trang_tri_dep",), ("check_in",)),
    ("đi nhóm đông", None, ("nhom_6_10", "nhom_tren_10"), ("tu_tap_nhom",)),
    ("nhóm đông", None, ("nhom_6_10", "nhom_tren_10"), ("tu_tap_nhom",)),
    ("đi nhóm", None, ("nhom_6_10", "nhom_tren_10"), ("tu_tap_nhom",)),
    ("tụ tập", None, ("nhom_6_10", "nhom_tren_10"), ("tu_tap_nhom",)),
    ("một mình", None, ("nhom_1",), ("ngoi_mot_minh",)),
    ("hẹn hò", None, ("hen_ho",), ("di_date",)),
    ("gia đình", RESTAURANT, ("gia_dinh",), ()),
    ("ấm cúng", RESTAURANT, ("am_cung",), ()),
    ("vỉa hè", RESTAURANT, ("via_he",), ()),
    ("nhậu", RESTAURANT, ("nhau",), ()),
    ("chay", RESTAURANT, ("chay",), ()),
    ("chỗ để ô tô", None, ("de_o_to",), ("cho_de_xe",)),
    ("chỗ đỗ ô tô", None, ("de_o_to",), ("cho_de_xe",)),
    ("để ô tô", None, ("de_o_to",), ("cho_de_xe",)),
    ("đỗ ô tô", None, ("de_o_to",), ("cho_de_xe",)),
    ("chỗ để xe", None, ("de_xe_may",), ("cho_de_xe",)),
)

HOURS: tuple[tuple[str, str], ...] = (
    ("mở cửa sau 22h", "late"),
    ("mở sau 22h", "late"),
    ("sau 22h", "late"),
    ("mở khuya", "late"),
    ("ăn khuya", "late"),
    ("đêm khuya", "late"),
    ("mở cửa 24h", "always"),
    ("mở 24h", "always"),
    ("mở 24/7", "always"),
    ("24/7", "always"),
    ("24h", "always"),
    ("ăn sáng sớm", "early"),
    ("sáng sớm", "early"),
    ("mở sớm", "early"),
)
HOUR_LABELS = {
    "late": "còn mở sau 22h",
    "always": "mở cả ngày đêm",
    "early": "mở từ 6h30 sáng",
}

HERE = ("ở gần đây", "xung quanh đây", "gần đây", "quanh đây", "gần tôi", "gần mình")
# (cụm mở đầu, là tên đường). "phố", "đường" đứng một mình phải gõ có dấu để không bắt nhầm "phở".
PLACE_MARKERS: tuple[tuple[str, bool], ...] = (
    ("trên đường", True),
    ("trên phố", True),
    ("ở gần", False),
    ("gần", False),
    ("quanh", False),
    ("khu vực", False),
    ("ở", False),
    ("tại", False),
    ("đường", True),
    ("phố", True),
)
STRICT_MARKERS = {"đường", "phố", "ở", "tại"}

KINDS: tuple[tuple[str, str | None], ...] = (
    ("quán cà phê", CAFE),
    ("quán cafe", CAFE),
    ("quán ăn", RESTAURANT),
    ("nhà hàng", RESTAURANT),
    ("chỗ ăn", RESTAURANT),
    ("ăn gì", RESTAURANT),
    ("cà phê", CAFE),
    ("cafe", CAFE),
    ("coffee", CAFE),
    ("quán", None),
)
# Chữ đệm, chỉ bỏ khi câu đã có phần hiểu được.
FILLERS = ("chỗ", "tìm", "cho", "đi", "có", "nào", "ngon", "mở cửa", "một người", "để", "và", "ăn")

PRICE = re.compile(
    r"(?<!\w)(?P<mode>dưới|duoi|tầm|tam|khoảng|khoang)?\s*(?P<value>\d{2,4})\s*"
    r"(?:k|nghìn|nghin|ngàn|ngan)(?!\w)"
    r"(?P<per>\s*(?:/\s*|một\s+|mot\s+|mỗi\s+|moi\s+)(?:người|nguoi|ly))?",
)
# Khoảng giá của từng tag, nghìn đồng.
BANDS = {
    RESTAURANT: (
        ("nguoi_duoi_50k", 0, 50),
        ("nguoi_50_100k", 50, 100),
        ("nguoi_100_200k", 100, 200),
        ("nguoi_200_500k", 200, 500),
        ("nguoi_tren_500k", 500, 100_000),
    ),
    CAFE: (
        ("ly_duoi_30k", 0, 30),
        ("ly_30_60k", 30, 60),
        ("ly_60_100k", 60, 100),
        ("ly_tren_100k", 100, 100_000),
    ),
}


@dataclass
class Parsed:
    name: str = ""  # phần còn lại, giữ nguyên cách gõ
    category: str | None = None
    tags: list[str] = field(default_factory=list)  # theo loại đã chọn
    wanted: list[str] = field(default_factory=list)  # cụm tiêu chí đã hiểu
    price: tuple[int, bool] | None = None  # (nghìn đồng, là mức trần)
    hours: str | None = None
    here: bool = False
    place: str | None = None  # tên chỗ hoặc đường sau chữ "gần", "trên đường"
    street: bool = False

    @property
    def structured(self) -> bool:
        return bool(self.tags or self.price or self.hours or self.here or self.place)


def _nfc(text: str) -> str:
    return unicodedata.normalize("NFC", text)


def _same(word: str, wanted: str) -> bool:
    """Gõ không dấu thì so không dấu, gõ có dấu thì phải đúng dấu."""
    lowered = word.lower()
    return lowered == wanted or (fold(lowered) == lowered and lowered == fold(wanted))


def _find(words: list[str], phrase: str) -> int | None:
    parts = phrase.split()
    for start in range(len(words) - len(parts) + 1):
        if all(_same(words[start + i], part) for i, part in enumerate(parts)):
            return start
    return None


def _take(words: list[str], phrase: str) -> bool:
    at = _find(words, phrase)
    if at is None:
        return False
    del words[at : at + len(phrase.split())]
    return True


def kind_of(words: list[str]) -> str | None:
    """Bỏ chữ chỉ loại quán khỏi câu và trả loại đó."""
    for phrase, category in KINDS:
        if _take(words, phrase):
            return category
    return None


def split_place(text: str) -> list[tuple[str, str, bool]]:
    """Các cách đọc "... gần X": (phần trước, X, X là tên đường). Nơi gọi chọn X có thật."""
    words = _nfc(text).split()
    found = []
    for marker, street in PLACE_MARKERS:
        parts = marker.split()
        for start in range(len(words) - len(parts)):
            chunk = words[start : start + len(parts)]
            exact = marker in STRICT_MARKERS
            pairs = zip(chunk, parts, strict=True)
            if all((word.lower() == part) if exact else _same(word, part) for word, part in pairs):
                rest = " ".join(words[start + len(parts) :])
                found.append((" ".join(words[:start]), rest, street))
    return found


def parse(text: str, place: tuple[str, str, bool] | None = None) -> Parsed:
    """`place` là cách đọc vị trí nơi gọi đã chọn từ split_place()."""
    parsed = Parsed()
    source = _nfc(text)
    if place:
        source, parsed.place, parsed.street = place
    price = PRICE.search(source.lower())
    if price:
        parsed.price = (int(price["value"]), (price["mode"] or "") in ("dưới", "duoi"))
        per = price["per"] or ""
        if "ly" in per:
            parsed.category = CAFE
        elif per:
            parsed.category = RESTAURANT
        source = source[: price.start()] + " " + source[price.end() :]
    words = source.split()

    for phrase in HERE:
        if _take(words, phrase):
            parsed.here = True
    for phrase, hours in HOURS:
        if parsed.hours is None and _take(words, phrase):
            parsed.hours = hours

    hits = []
    for phrase, category, restaurant, cafe in CRITERIA:
        if _take(words, phrase):
            hits.append((phrase, category, restaurant, cafe))

    named_kind = kind_of(list(words))
    forced = next((category for _, category, _, _ in hits if category), None)
    parsed.category = parsed.category or named_kind or forced
    if parsed.price and not parsed.category:
        parsed.category = RESTAURANT
    if hits:
        parsed.category = parsed.category or RESTAURANT
        for phrase, _, restaurant, cafe in hits:
            keys = restaurant if parsed.category == RESTAURANT else cafe
            if keys:
                parsed.wanted.append(phrase)
                parsed.tags += [k for k in keys if k not in parsed.tags]
            else:  # tiêu chí không dùng cho loại đang hỏi: giữ lại làm chữ trong tên
                words += phrase.split()

    if not parsed.structured:
        # Không hiểu thêm được gì thì cả câu là tên quán: không đoán loại từ chữ trong tên.
        return Parsed(name=_nfc(text).strip(" ,.-"))
    kind_of(words)
    for filler in FILLERS:
        while _take(words, filler):
            pass
    parsed.name = " ".join(words).strip(" ,.-")
    return parsed


def price_tags(category: str, value: int, ceiling: bool) -> list[str]:
    if ceiling:
        return [key for key, low, _ in BANDS[category] if low < value]
    return [key for key, low, high in BANDS[category] if low <= value <= high]
