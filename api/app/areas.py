"""Các khu người dùng chọn được. Tâm và bán kính là khung gần đúng, không phải ranh giới.

Cấp quận đã bỏ từ 01/07/2025 nên không dựa vào ranh giới hành chính; tên khu vẫn là tên người ta
quen gọi. Khớp với DISTRICTS bên web (lib/explore.ts).
"""

# khoá: (tên, vĩ độ, kinh độ, bán kính m). Cầu Giấy là khu làm dày trước.
SPOTS: dict[str, tuple[str, float, float, int]] = {
    "cau_giay": ("Cầu Giấy", 21.034, 105.790, 2500),
    "dong_da": ("Đống Đa", 21.016, 105.825, 2200),
    "hoan_kiem": ("Hoàn Kiếm", 21.029, 105.852, 1700),
    "ba_dinh": ("Ba Đình", 21.037, 105.827, 2000),
    "hai_ba_trung": ("Hai Bà Trưng", 21.008, 105.855, 2200),
    "tay_ho": ("Tây Hồ", 21.065, 105.822, 2500),
    "thanh_xuan": ("Thanh Xuân", 20.996, 105.810, 2000),
    "long_bien": ("Long Biên", 21.045, 105.890, 3000),
    "gia_lam": ("Gia Lâm", 21.020, 105.938, 2800),
}


def _box(lat: float, lng: float, radius: int) -> tuple[float, float, float, float]:
    """Khung chữ nhật (nam, tây, bắc, đông) bao vòng tròn."""
    dy, dx = radius / 111_000, radius / 104_000  # 1 độ ở vĩ độ Hà Nội
    return (round(lat - dy, 4), round(lng - dx, 4), round(lat + dy, 4), round(lng + dx, 4))


# Cho trang quản trị và kiểm dữ liệu. Ba khu đầu giữ khung đã dùng từ trước để số đo không nhảy.
AREAS: dict[str, tuple[float, float, float, float]] = {
    **{key.replace("_", "-"): _box(lat, lng, r) for key, (_, lat, lng, r) in SPOTS.items()},
    "cau-giay": (21.005, 105.765, 21.055, 105.810),
    "dong-da": (20.998, 105.800, 21.032, 105.845),
    "hoan-kiem": (21.015, 105.838, 21.045, 105.865),
}
