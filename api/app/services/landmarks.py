"""Tên chỗ người ta hay nói ("hồ Gươm") ra toạ độ, không cần dịch vụ bên ngoài.

Toạ độ là tâm gần đúng, chỉ dùng làm tâm vùng tìm. Không có trong danh sách thì thử tên đường
trong địa chỉ các quán đã nhập, rồi mới tới Goong (nếu có key).
"""

import re
import unicodedata
from dataclasses import dataclass

from geoalchemy2 import Geometry
from sqlalchemy import cast, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Place
from app.services import geocoding

HANOI = (21.0285, 105.8522)
# Ít quán hơn mức này thì tên đường chưa đủ tin để lấy làm tâm.
MIN_STREET_PLACES = 3


@dataclass
class Spot:
    label: str
    lat: float
    lng: float


def _spot(label: str, lat: float, lng: float, *aliases: str) -> tuple[Spot, tuple[str, ...]]:
    return Spot(label, lat, lng), (label, *aliases)


LANDMARKS = (
    _spot("Hồ Gươm", 21.0287, 105.8524, "hồ hoàn kiếm", "bờ hồ"),
    _spot("Phố cổ", 21.0345, 105.8500, "phố cổ hà nội", "tạ hiện"),
    _spot("Nhà thờ Lớn", 21.0287, 105.8490),
    _spot("Nhà hát Lớn", 21.0242, 105.8575),
    _spot("Chợ Đồng Xuân", 21.0381, 105.8498, "đồng xuân"),
    _spot("Ga Hà Nội", 21.0245, 105.8412, "ga hàng cỏ"),
    _spot("Văn Miếu", 21.0277, 105.8355, "quốc tử giám"),
    _spot("Lăng Bác", 21.0369, 105.8346, "quảng trường ba đình"),
    _spot("Hồ Trúc Bạch", 21.0463, 105.8380, "trúc bạch"),
    _spot("Hồ Tây", 21.0530, 105.8260),
    _spot("Hồ Nghĩa Tân", 21.0420, 105.7940, "công viên nghĩa tân"),
    _spot("Đại học Quốc gia", 21.0378, 105.7825, "đhqg", "đại học sư phạm"),
    _spot("Đại học Bách Khoa", 21.0056, 105.8434, "bách khoa"),
    _spot("Keangnam", 21.0170, 105.7838),
    _spot("Mỹ Đình", 21.0282, 105.7748, "sân mỹ đình", "bến xe mỹ đình"),
    _spot("Royal City", 21.0028, 105.8150),
    _spot("Quận Hoàn Kiếm", 21.0295, 105.8520, "hoàn kiếm"),
    _spot("Quận Cầu Giấy", 21.0340, 105.7900, "cầu giấy"),
    _spot("Quận Đống Đa", 21.0160, 105.8250, "đống đa"),
    _spot("Khu Ba Đình", 21.0370, 105.8270, "ba đình"),
    _spot("Khu Hai Bà Trưng", 21.0080, 105.8550, "hai bà trưng"),
    _spot("Khu Tây Hồ", 21.0650, 105.8220, "tây hồ"),
    _spot("Khu Thanh Xuân", 20.9960, 105.8100, "thanh xuân"),
    _spot("Khu Long Biên", 21.0450, 105.8900, "long biên"),
    _spot("Khu Gia Lâm", 21.0200, 105.9380, "gia lâm"),
)


def fold(text: str) -> str:
    plain = unicodedata.normalize("NFD", text.lower().replace("đ", "d"))
    return " ".join("".join(c for c in plain if not unicodedata.combining(c)).split())


def match_landmark(name: str) -> Spot | None:
    """Khớp tên dài nhất, để "hồ hoàn kiếm" không rơi vào cả quận."""
    wanted = fold(name)
    found = [
        (len(alias), spot)
        for spot, aliases in LANDMARKS
        for alias in map(fold, aliases)
        if re.search(rf"\b{re.escape(alias)}\b", wanted)
    ]
    return max(found, key=lambda item: item[0])[1] if found else None


def exact_landmark(name: str) -> Spot | None:
    """Cả cụm đúng là một tên chỗ, không chỉ chứa nó."""
    wanted = fold(name)
    return next((spot for spot, aliases in LANDMARKS if wanted in map(fold, aliases)), None)


async def street_spot(session: AsyncSession, name: str) -> Spot | None:
    street = re.sub(r"^(phố|đường|ngõ)\s+", "", name.strip(), flags=re.IGNORECASE)
    if len(street) < 4:
        return None
    escaped = street.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    point = cast(Place.geom, Geometry)
    # Trung vị, không phải trung bình: tên đường trùng ở quận khác (Duy Tân, Tống Duy Tân)
    # không kéo tâm ra giữa đồng.
    count, lat, lng = (
        await session.execute(
            select(
                func.count(),
                func.percentile_cont(0.5).within_group(func.ST_Y(point)).label("lat"),
                func.percentile_cont(0.5).within_group(func.ST_X(point)).label("lng"),
            ).where(func.unaccent(Place.address).ilike(func.unaccent(f"%{escaped}%"), escape="\\"))
        )
    ).one()
    if count < MIN_STREET_PLACES:
        return None
    return Spot(f"Đường {street.title()}", float(lat), float(lng))


HOUSE_NUMBER = re.compile(r"^(?:(?:số(?: nhà)?|ngõ|ngách|hẻm)\s*)?\d+[\w/-]*\s+", re.IGNORECASE)


async def start_spot(session: AsyncSession, text: str) -> tuple[Spot, bool] | None:
    """Điểm đi người dùng gõ. Trả (chỗ, chỉ là ước chừng).

    Có Goong thì tìm đúng địa chỉ. Không có thì chỉ định vị được tên chỗ quen hoặc tên đường:
    bỏ số nhà, số ngõ rồi lấy giữa đường, và nói rõ là ước chừng.
    """
    suggestions = await geocoding.search_address(text, *HANOI)
    if suggestions and (at := await geocoding.address_location(suggestions[0]["ref"])):
        return Spot(suggestions[0]["label"], *at), False
    bare = text.split(",")[0].strip()
    numbered = False
    while found := HOUSE_NUMBER.match(bare):
        bare, numbered = bare[found.end() :], True
    # "118 đường Cầu Giấy" là một con đường, không phải cả khu Cầu Giấy.
    if not numbered and (spot := exact_landmark(bare)):
        return spot, True
    if spot := await street_spot(session, bare):
        # "giữa đường X": nói luôn là lấy khoảng giữa con đường.
        return Spot(f"giữa {spot.label[0].lower()}{spot.label[1:]}", spot.lat, spot.lng), True
    if not numbered and (spot := match_landmark(bare)):
        return spot, True
    return None


async def locate(session: AsyncSession, name: str) -> Spot | None:
    if spot := match_landmark(name):
        return spot
    if spot := await street_spot(session, name):
        return spot
    suggestions = await geocoding.search_address(name, *HANOI)
    if suggestions and (at := await geocoding.address_location(suggestions[0]["ref"])):
        return Spot(suggestions[0]["label"], *at)
    return None
