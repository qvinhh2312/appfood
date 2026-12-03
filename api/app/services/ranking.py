"""Xếp hạng 2 vòng (mục 14): loại cứng rồi chấm điểm. Code thuần, không dùng LLM."""

import re
import unicodedata
from dataclasses import dataclass
from datetime import UTC, datetime

from app.schemas import MentionOut
from app.services.mentions import sources_for
from app.tags import CATALOG

# Trọng số mục 14. Chưa có review nên "điểm cùng gu" chưa tính được, còn "độ phổ biến" tạm lấy
# từ lượt được nhắc: điểm được chia lại trên các thành phần đang có.
WEIGHTS = {"match": 0.40, "taste": 0.25, "trust": 0.15, "near": 0.10, "popularity": 0.10}

MANUAL_CONFIDENCE = 1.0
# Theo số người đăng khác nhau cùng gợi ý; luôn thấp hơn tag nhập tay vì có thể là quảng cáo.
MENTION_CONFIDENCE = (0.7, 0.8, 0.9)
POPULAR_SOURCES = 3  # từ ngần này người đăng trong 30 ngày thì điểm phổ biến tối đa
CUISINE_CONFIDENCE = 0.6
NAME_CONFIDENCE = 0.5

CUISINE_TAGS = {
    "pizza": "pizza",
    "burger": "burger",
    "chicken": "ga_ran",
    "fried_chicken": "ga_ran",
    "korean": "mon_han",
    "japanese": "mon_nhat",
    "sushi": "mon_nhat",
    "thai": "mon_thai",
    "seafood": "hai_san",
    "barbecue": "nuong",
    "hot_pot": "lau",
    "hotpot": "lau",
    "vegetarian": "chay",
    "vegan": "chay",
    "pho": "pho",
    "bubble_tea": "tra_sua",
    "cake": "banh_ngot",
    "buffet": "buffet",
}
# Khớp có dấu và nguyên từ, để "phố" không thành "phở".
NAME_TAGS = {
    "phở": "pho",
    "bún chả": "bun_cha",
    "bún bò": "bun_bo",
    "bún riêu": "bun_rieu",
    "bún đậu": "bun_dau",
    "miến": "mien",
    "mì cay": "mi_cay",
    "hủ tiếu": "hu_tieu",
    "cháo": "chao",
    "cơm tấm": "com_tam",
    "bánh mì": "banh_mi",
    "xôi": "xoi",
    "bánh cuốn": "banh_cuon",
    "lẩu": "lau",
    "nướng": "nuong",
    "hải sản": "hai_san",
    "ốc": "oc",
    "pizza": "pizza",
    "dimsum": "dimsum",
    "buffet": "buffet",
    "trà sữa": "tra_sua",
    "chay": "chay",
    "rooftop": "rooftop",
    "roof top": "rooftop",
    "sân thượng": "rooftop",
    "tầng thượng": "rooftop",
}
_NAME_PATTERNS = [(re.compile(rf"(?<!\w){re.escape(k)}(?!\w)"), v) for k, v in NAME_TAGS.items()]


def tag_confidence(
    category: str, name: str, sub_tags: list[str], manual: list[str]
) -> dict[str, float]:
    """Tag nhập tay là chắc chắn; tag suy từ OSM và tên quán chỉ là phỏng đoán."""
    allowed = {t["key"] for g in CATALOG.get(category, []) for t in g["tags"]}
    found: dict[str, float] = {}
    lowered = unicodedata.normalize("NFC", name).lower()
    for pattern, tag in _NAME_PATTERNS:
        if tag in allowed and pattern.search(lowered):
            found[tag] = NAME_CONFIDENCE
    for cuisine in sub_tags:
        tag = CUISINE_TAGS.get(cuisine.lower().replace(" ", "_"))
        if tag in allowed:
            found[tag] = CUISINE_CONFIDENCE
    found.update({tag: MANUAL_CONFIDENCE for tag in manual if tag in allowed})
    return found


def add_mentions(
    category: str, tags: dict[str, float], mentions: list[MentionOut]
) -> dict[str, float]:
    allowed = {t["key"] for g in CATALOG.get(category, []) for t in g["tags"]}
    result = dict(tags)
    for tag in allowed.intersection(p for m in mentions for p in m.purposes):
        count = sources_for(mentions, [tag])
        confidence = MENTION_CONFIDENCE[min(count, len(MENTION_CONFIDENCE)) - 1]
        result[tag] = max(result.get(tag, 0.0), confidence)
    return result


@dataclass
class Criterion:
    label: str
    keys: tuple[str, ...]  # chỉ cần một khoá khớp


def group_criteria(category: str, keys: list[str]) -> list[Criterion]:
    result = []
    for group in CATALOG[category]:
        chosen = [t for t in group["tags"] if t["key"] in keys]
        if not chosen:
            continue
        if group["any_of"]:
            label = f"{group['label']}: {' hoặc '.join(t['label'] for t in chosen)}"
            result.append(Criterion(label, tuple(t["key"] for t in chosen)))
        else:
            result += [Criterion(t["label"], (t["key"],)) for t in chosen]
    return result


def best(criterion: Criterion, tags: dict[str, float]) -> float:
    return max((tags.get(k, 0.0) for k in criterion.keys), default=0.0)


def trust(verified_at: datetime | None, has_hours: bool, now: datetime | None = None) -> float:
    if verified_at is None:
        return 0.5 if has_hours else 0.35
    days = ((now or datetime.now(UTC)) - verified_at).days
    return 1.0 - 0.5 * min(max(days, 0) / 365, 1.0)


def score(components: dict[str, float]) -> float:
    total = sum(WEIGHTS[name] for name in components)
    return sum(WEIGHTS[name] * value for name, value in components.items()) / total
