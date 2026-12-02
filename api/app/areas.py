"""Khung chữ nhật (nam, tây, bắc, đông) bao gần đúng 3 quận cũ.

Cấp quận đã bỏ từ 01/07/2025 nên không dựa vào ranh giới hành chính.
"""

AREAS: dict[str, tuple[float, float, float, float]] = {
    "cau-giay": (21.005, 105.765, 21.055, 105.810),
    "dong-da": (20.998, 105.800, 21.032, 105.845),
    "hoan-kiem": (21.015, 105.838, 21.045, 105.865),
}
