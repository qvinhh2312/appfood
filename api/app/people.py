"""Thông tin người hỏi tự khai (tuổi, giới tính, sở thích) và cách tả cho trợ lý.

Tất cả đều không bắt buộc với khách. Chỉ tả đúng điều được khai, không suy thêm.
"""

from datetime import datetime

from app.services.opening_hours import VN_TZ

# Dưới tuổi này cần cha mẹ đồng ý (design.md mục 16); chưa làm được nên chưa cho tạo tài khoản.
MIN_ACCOUNT_AGE = 16

GENDERS = {"nam": "nam", "nu": "nữ", "khac": "khác"}
AGE_GROUPS = {
    "15_17": "15 đến 17 tuổi",
    "18_22": "18 đến 22 tuổi",
    "23_29": "23 đến 29 tuổi",
    "30_up": "từ 30 tuổi",
}
# Khoá đã lưu trong database: chỉ thêm mới, không đổi tên.
LIKES = {
    "do_an_ngon": "Đồ ăn ngon là chính",
    "binh_dan": "Bình dân, giá mềm",
    "nhau": "Lai rai, đi nhậu",
    "an_cay": "Ăn cay",
    "chay": "Ăn chay",
    "do_ngot": "Đồ ngọt, bánh",
    "chup_anh": "Chỗ đẹp để chụp ảnh",
    "yen_tinh": "Yên tĩnh",
    "soi_dong": "Sôi động",
    "ngoai_troi": "Ngoài trời, vỉa hè",
    "sang_trong": "Chỉn chu, sang trọng",
    "lam_viec": "Ngồi làm việc, học",
}


BUDGETS = {
    "duoi_50": "dưới 50 nghìn một người",
    "50_100": "50 đến 100 nghìn một người",
    "100_200": "100 đến 200 nghìn một người",
    "200_500": "200 đến 500 nghìn một người",
    "tren_500": "trên 500 nghìn một người",
}
VEHICLES = {"di_bo": "đi bộ", "xe_may": "xe máy", "o_to": "ô tô", "cong_cong": "xe buýt, tàu"}
COMPANY = {
    "mot_minh": "một mình",
    "nguoi_yeu": "người yêu",
    "ban_be": "bạn bè",
    "gia_dinh": "gia đình",
    "dong_nghiep": "đồng nghiệp",
}


def needs(prefs: dict | None) -> list[str]:
    """Nhu cầu tự khai thành từng cụm chữ."""
    prefs = prefs or {}
    parts = []
    if budget := BUDGETS.get(prefs.get("budget")):
        parts.append(f"ngân sách thường {budget}")
    if company := [COMPANY[k] for k in prefs.get("company") or [] if k in COMPANY]:
        parts.append("hay đi cùng " + ", ".join(company))
    if vehicle := VEHICLES.get(prefs.get("vehicle")):
        parts.append(f"thường đi bằng {vehicle}")
    if dishes := prefs.get("dishes"):
        parts.append("món hay ăn: " + _plain(dishes))
    if avoid := prefs.get("avoid"):
        parts.append("không ăn được hoặc tránh: " + _plain(avoid))
    return parts


def _plain(text: str) -> str:
    """Chữ người dùng gõ không được đóng hay mở thẻ bối cảnh."""
    return " ".join(text.replace("<", " ").replace(">", " ").split())


def age_of(birth_year: int) -> int:
    """Tuổi tính theo năm; chưa tới sinh nhật thì có thể lớn hơn tuổi thật một tuổi."""
    return datetime.now(VN_TZ).year - birth_year


def age_group(age: int) -> str:
    if age < 18:
        return "15_17"
    if age <= 22:
        return "18_22"
    if age <= 29:
        return "23_29"
    return "30_up"


def describe(
    age: str | None,
    gender: str | None,
    likes: list[str],
    note: str | None = None,
    prefs: dict | None = None,
) -> str | None:
    """Một dòng về người hỏi để đưa vào bối cảnh của trợ lý; None khi chưa khai gì."""
    parts = []
    if age:
        parts.append(AGE_GROUPS[age])
    if gender:
        parts.append(f"giới tính {GENDERS[gender]}")
    if likes:
        parts.append("sở thích đã khai: " + ", ".join(LIKES[k] for k in likes if k in LIKES))
    parts += needs(prefs)
    if note:
        parts.append("tự kể thêm: " + _plain(note))
    return "; ".join(parts) or None
