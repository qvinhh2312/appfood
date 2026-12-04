"""Danh sách tag cố định (mục 13). Bảng tick, bộ lọc và trích xuất review dùng chung file này.

Khoá tag đã lưu trong database: chỉ thêm mới, không đổi tên.
"""


def _group(label: str, *tags: tuple[str, str], any_of: bool = False) -> dict:
    """any_of: các lựa chọn loại trừ nhau, chọn nhiều nghĩa là "một trong số đó"."""
    items = [{"key": key, "label": text} for key, text in tags]
    return {"label": label, "any_of": any_of, "tags": items}


CATALOG: dict[str, list[dict]] = {
    "restaurant": [
        _group(
            "Đi để làm gì",
            ("nhau", "Đi nhậu, có bia"),
            ("an_la_chinh", "Đồ ăn ngon là chính"),
            ("hen_ho", "Hẹn hò"),
            ("gia_dinh", "Đi cùng gia đình"),
            ("trang_tri_dep", "Trang trí đẹp, chụp ảnh"),
        ),
        _group(
            "Món nước",
            ("pho", "Phở"),
            ("bun_cha", "Bún chả"),
            ("bun_bo", "Bún bò"),
            ("bun_rieu", "Bún riêu"),
            ("bun_dau", "Bún đậu"),
            ("mien", "Miến"),
            ("mi_cay", "Mì cay"),
            ("hu_tieu", "Hủ tiếu"),
            ("chao", "Cháo"),
        ),
        _group(
            "Món khô, cơm",
            ("com_tam", "Cơm tấm"),
            ("com_van_phong", "Cơm văn phòng"),
            ("banh_mi", "Bánh mì"),
            ("xoi", "Xôi"),
            ("banh_cuon", "Bánh cuốn"),
            ("nem", "Nem"),
            ("an_vat", "Đồ ăn vặt"),
        ),
        _group(
            "Nhóm tụ tập",
            ("lau", "Lẩu"),
            ("nuong", "Nướng"),
            ("hai_san", "Hải sản"),
            ("do_rung", "Đồ rừng"),
            ("oc", "Ốc"),
            ("buffet", "Buffet"),
        ),
        _group(
            "Ẩm thực nước ngoài",
            ("ga_ran", "Gà rán"),
            ("pizza", "Pizza"),
            ("burger", "Burger"),
            ("dimsum", "Dimsum"),
            ("lau_trung", "Lẩu Trung"),
            ("mon_han", "Món Hàn"),
            ("mon_nhat", "Món Nhật"),
            ("mon_thai", "Món Thái"),
        ),
        _group(
            "Khẩu vị",
            ("cay", "Cay"),
            ("khong_cay", "Không cay"),
            ("chay", "Chay"),
            ("nhieu_rau", "Nhiều rau"),
            ("dam_da", "Đậm đà"),
        ),
        _group(
            "Ngân sách / người",
            ("nguoi_duoi_50k", "Dưới 50k"),
            ("nguoi_50_100k", "50k đến 100k"),
            ("nguoi_100_200k", "100k đến 200k"),
            ("nguoi_200_500k", "200k đến 500k"),
            ("nguoi_tren_500k", "Trên 500k"),
            any_of=True,
        ),
        _group(
            "Số người",
            ("nhom_1", "1"),
            ("nhom_2", "2"),
            ("nhom_3_5", "3 đến 5"),
            ("nhom_6_10", "6 đến 10"),
            ("nhom_tren_10", "Trên 10"),
            any_of=True,
        ),
        _group(
            "Không khí",
            ("on_ao_vui", "Ồn ào vui nhộn"),
            ("via_he", "Bình dân vỉa hè"),
            ("am_cung", "Ấm cúng"),
            ("sang_trong", "Sang trọng"),
            ("phong_rieng", "Riêng tư, có phòng riêng"),
        ),
        _group(
            "Tiện ích",
            ("de_xe_may", "Chỗ để xe máy"),
            ("de_o_to", "Chỗ để ô tô"),
            ("dieu_hoa", "Điều hòa"),
            ("mo_muon", "Mở muộn sau 22h"),
            ("phuc_vu_nhanh", "Phục vụ nhanh"),
            ("nhan_dat_ban", "Nhận đặt bàn"),
        ),
    ],
    "cafe": [
        _group(
            "Mục đích",
            ("lam_viec", "Làm việc"),
            ("ngoi_hoc", "Ngồi học"),
            ("di_date", "Đi date"),
            ("tu_tap_nhom", "Tụ tập nhóm"),
            ("check_in", "Chụp ảnh check-in"),
            ("ngoi_mot_minh", "Ngồi một mình"),
        ),
        _group(
            "Không gian",
            ("may_lanh", "Trong nhà máy lạnh"),
            ("ngoai_troi", "Ngoài trời"),
            ("san_vuon", "Sân vườn cây xanh"),
            ("rooftop", "Rooftop"),
            ("view_ho_pho", "View hồ hoặc phố"),
            ("pho_co", "Phố cổ"),
        ),
        _group(
            "Độ ồn",
            ("yen_tinh", "Yên tĩnh"),
            ("on_vua_phai", "Vừa phải"),
            ("soi_dong", "Sôi động"),
            ("nhac_song", "Có nhạc sống"),
        ),
        _group(
            "Đồ uống ngon",
            ("ca_phe_may", "Cà phê pha máy"),
            ("ca_phe_muoi", "Cà phê muối"),
            ("ca_phe_trung", "Cà phê trứng"),
            ("tra_sua", "Trà sữa"),
            ("tra_dao", "Trà đạo"),
            ("sinh_to", "Sinh tố"),
            ("banh_ngot", "Bánh ngọt"),
        ),
        _group(
            "Làm việc",
            ("wifi_manh", "Wifi mạnh"),
            ("nhieu_o_cam", "Nhiều ổ cắm"),
            ("ban_rong", "Bàn rộng"),
            ("mo_khuya", "Mở 24h hoặc đến khuya"),
            ("ngoi_lau", "Ngồi lâu không bị nhắc"),
        ),
        _group(
            "Date",
            ("rieng_tu", "Riêng tư"),
            ("anh_sang_dep", "Ánh sáng đẹp"),
            ("ghe_doi", "Ghế đôi"),
            ("view_toi_dep", "View đẹp buổi tối"),
        ),
        _group(
            "Ngân sách / ly",
            ("ly_duoi_30k", "Dưới 30k"),
            ("ly_30_60k", "30k đến 60k"),
            ("ly_60_100k", "60k đến 100k"),
            ("ly_tren_100k", "Trên 100k"),
            any_of=True,
        ),
        _group(
            "Tiện ích",
            ("cho_de_xe", "Chỗ để xe"),
            ("thu_cung", "Thân thiện thú cưng"),
            ("khu_hut_thuoc", "Có khu hút thuốc"),
            ("cam_hut_thuoc", "Cấm hút thuốc"),
        ),
    ],
}


# Nhóm nói quán bán món gì. Người đã chọn món thì quán không có món đó không phải gợi ý.
DISH_GROUPS = {"Món nước", "Món khô, cơm", "Nhóm tụ tập", "Ẩm thực nước ngoài"}


# Nhóm nói người ta đi để làm gì. Sao của người đi cùng mục đích đáng tin hơn sao chung.
PURPOSE_GROUPS = {"Đi để làm gì", "Mục đích"}


def purpose_tags(category: str) -> set[str]:
    groups = (g for g in CATALOG.get(category, []) if g["label"] in PURPOSE_GROUPS)
    return {tag["key"] for group in groups for tag in group["tags"]}


def dish_tags(category: str) -> set[str]:
    groups = (g for g in CATALOG.get(category, []) if g["label"] in DISH_GROUPS)
    return {tag["key"] for group in groups for tag in group["tags"]}


# Người viết đánh giá chọn một khoảng giá đã trả; đó cũng là nguồn dữ liệu giá của quán.
BUDGET_GROUPS = {"Ngân sách / người", "Ngân sách / ly"}


def budget_tags(category: str) -> set[str]:
    groups = (g for g in CATALOG.get(category, []) if g["label"] in BUDGET_GROUPS)
    return {tag["key"] for group in groups for tag in group["tags"]}


def allowed_tags(category: str) -> set[str]:
    return {tag["key"] for group in CATALOG.get(category, []) for tag in group["tags"]}


_LABELS = {t["key"]: t["label"] for groups in CATALOG.values() for g in groups for t in g["tags"]}


def label_of(key: str) -> str:
    return _LABELS.get(key, key)
