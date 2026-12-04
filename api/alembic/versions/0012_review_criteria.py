"""bộ tiêu chí đánh giá v1 cho quán ăn và cafe"""

# Dòng dữ liệu để nguyên một dòng cho dễ đọc.
# ruff: noqa: E501

from alembic import op

revision = "0012"
down_revision = "0011"


def upgrade():
    # code ổn định qua các version; tag là đặc điểm tương đương trong app/tags.py nếu có.
    # Sửa nhãn hay tắt một tiêu chí là sửa dòng trong bảng, không cần deploy. Đổi nghĩa của
    # tiêu chí thì thêm version mới, để đánh giá cũ vẫn hiểu đúng.
    op.execute("""
        CREATE TABLE review_criteria (
            category varchar(16) NOT NULL,
            version smallint NOT NULL,
            code varchar(32) NOT NULL,
            group_label varchar(40) NOT NULL,
            label varchar(60) NOT NULL,
            hint varchar(120) NOT NULL,
            tag varchar(40),
            position smallint NOT NULL,
            active boolean NOT NULL DEFAULT true,
            PRIMARY KEY (category, version, code)
        )
    """)
    op.execute("""
        INSERT INTO review_criteria
            (category, version, code, group_label, label, hint, tag, position)
        VALUES
            ('restaurant', 1, 'taste', 'Sản phẩm', 'Hương vị', 'Món ngon, nêm vừa miệng', NULL, 1),
            ('restaurant', 1, 'portion', 'Sản phẩm', 'Khẩu phần', 'Ăn đủ no so với giá', NULL, 2),
            ('restaurant', 1, 'freshness', 'Sản phẩm', 'Đồ tươi, sạch', 'Nguyên liệu tươi, không mùi lạ', NULL, 3),
            ('restaurant', 1, 'value', 'Chi phí', 'Đáng tiền', 'Số tiền bỏ ra thấy xứng', NULL, 4),
            ('restaurant', 1, 'serve_speed', 'Dịch vụ', 'Lên món nhanh', 'Không phải chờ lâu', 'phuc_vu_nhanh', 5),
            ('restaurant', 1, 'staff_attitude', 'Dịch vụ', 'Thái độ phục vụ', 'Nhân viên nhiệt tình, lịch sự', NULL, 6),
            ('restaurant', 1, 'cleanliness', 'Không gian', 'Quán sạch sẽ', 'Bàn ghế, bát đũa, sàn đều sạch', NULL, 7),
            ('restaurant', 1, 'group_friendly', 'Không gian', 'Đi nhóm được', 'Đủ chỗ cho nhóm ngồi cùng nhau', NULL, 8),
            ('restaurant', 1, 'parking', 'Tiện ích', 'Chỗ để xe', 'Gửi xe dễ, không phải tìm', 'de_xe_may', 9),
            ('restaurant', 1, 'air_con', 'Tiện ích', 'Mát, có điều hòa', 'Ngồi không nóng bí', 'dieu_hoa', 10),
            ('cafe', 1, 'drink_quality', 'Sản phẩm', 'Đồ uống ngon', 'Pha ngon, đúng vị', NULL, 1),
            ('cafe', 1, 'value', 'Chi phí', 'Đáng tiền', 'Số tiền bỏ ra thấy xứng', NULL, 2),
            ('cafe', 1, 'staff_attitude', 'Dịch vụ', 'Thái độ phục vụ', 'Nhân viên nhiệt tình, lịch sự', NULL, 3),
            ('cafe', 1, 'stay_long', 'Dịch vụ', 'Ngồi lâu thoải mái', 'Ngồi mấy tiếng không bị nhắc', 'ngoi_lau', 4),
            ('cafe', 1, 'quietness', 'Không gian', 'Yên tĩnh', 'Nói chuyện, tập trung được', 'yen_tinh', 5),
            ('cafe', 1, 'privacy', 'Không gian', 'Riêng tư, hợp hẹn hò', 'Có góc ngồi riêng', 'rieng_tu', 6),
            ('cafe', 1, 'decor', 'Không gian', 'View và trang trí', 'Đẹp, muốn chụp ảnh', NULL, 7),
            ('cafe', 1, 'wifi', 'Làm việc', 'Wifi mạnh', 'Vào nhanh, không rớt', 'wifi_manh', 8),
            ('cafe', 1, 'power_outlet', 'Làm việc', 'Đủ ổ cắm', 'Chỗ nào cũng cắm sạc được', 'nhieu_o_cam', 9),
            ('cafe', 1, 'work_desk', 'Làm việc', 'Bàn ghế ngồi làm việc', 'Bàn đủ rộng, ghế đỡ lưng', 'ban_rong', 10),
            ('cafe', 1, 'parking', 'Tiện ích', 'Chỗ để xe', 'Gửi xe dễ, không phải tìm', 'cho_de_xe', 11),
            ('cafe', 1, 'air_con', 'Tiện ích', 'Mát, có điều hòa', 'Ngồi không nóng bí', 'may_lanh', 12)
    """)


def downgrade():
    op.execute("DROP TABLE review_criteria")
