# Review Taxonomy v1

Trạng thái: **đã duyệt ngày 04/12/2026** (sửa sau nếu cần, xem mục Cách sửa). Dữ liệu nằm trong bảng
`review_criteria` (migration 0012), đọc qua `GET /review-criteria?category=restaurant|cafe`. Form đánh
giá và hồ sơ tiêu chí của quán đang dùng bộ này.

Mỗi tiêu chí có ba lựa chọn: **Tốt**, **Không tốt**, **Không để ý**. "Không để ý" không tính vào
điểm: không ai nhắc wifi không có nghĩa wifi kém. Không bắt buộc chọn tiêu chí nào.

## Quán ăn (10)

| Mã | Nhóm | Nhãn | "Tốt" nghĩa là |
| --- | --- | --- | --- |
| `taste` | Sản phẩm | Hương vị | Món ngon, nêm vừa miệng |
| `portion` | Sản phẩm | Khẩu phần | Ăn đủ no so với giá |
| `freshness` | Sản phẩm | Đồ tươi, sạch | Nguyên liệu tươi, không mùi lạ |
| `value` | Chi phí | Đáng tiền | Số tiền bỏ ra thấy xứng |
| `serve_speed` | Dịch vụ | Lên món nhanh | Không phải chờ lâu |
| `staff_attitude` | Dịch vụ | Thái độ phục vụ | Nhân viên nhiệt tình, lịch sự |
| `cleanliness` | Không gian | Quán sạch sẽ | Bàn ghế, bát đũa, sàn đều sạch |
| `group_friendly` | Không gian | Đi nhóm được | Đủ chỗ cho nhóm ngồi cùng nhau |
| `parking` | Tiện ích | Chỗ để xe | Gửi xe dễ, không phải tìm |
| `air_con` | Tiện ích | Mát, có điều hòa | Ngồi không nóng bí |

## Cafe (12)

| Mã | Nhóm | Nhãn | "Tốt" nghĩa là |
| --- | --- | --- | --- |
| `drink_quality` | Sản phẩm | Đồ uống ngon | Pha ngon, đúng vị |
| `value` | Chi phí | Đáng tiền | Số tiền bỏ ra thấy xứng |
| `staff_attitude` | Dịch vụ | Thái độ phục vụ | Nhân viên nhiệt tình, lịch sự |
| `stay_long` | Dịch vụ | Ngồi lâu thoải mái | Ngồi mấy tiếng không bị nhắc |
| `quietness` | Không gian | Yên tĩnh | Nói chuyện, tập trung được |
| `privacy` | Không gian | Riêng tư, hợp hẹn hò | Có góc ngồi riêng |
| `decor` | Không gian | View và trang trí | Đẹp, muốn chụp ảnh |
| `wifi` | Làm việc | Wifi mạnh | Vào nhanh, không rớt |
| `power_outlet` | Làm việc | Đủ ổ cắm | Chỗ nào cũng cắm sạc được |
| `work_desk` | Làm việc | Bàn ghế ngồi làm việc | Bàn đủ rộng, ghế đỡ lưng |
| `parking` | Tiện ích | Chỗ để xe | Gửi xe dễ, không phải tìm |
| `air_con` | Tiện ích | Mát, có điều hòa | Ngồi không nóng bí |

## Hai chỗ khác bản chốt

- **"Trong nhà / ngoài trời" và "Mở muộn" không nằm trong phần chấm.** Đó là sự thật về quán, không
  phải thứ để khen chê: ngoài trời, máy lạnh đã là đặc điểm trong `api/app/tags.py`; mở muộn tính
  từ giờ mở cửa. Bỏ hai mục này cũng giữ cafe đúng giới hạn 10 đến 12 tiêu chí.
- **Mã dùng tiếng Anh** (`quietness`, `power_outlet`) như ví dụ trong bản chốt. Cột `tag` nối tiêu
  chí với đặc điểm cũ để dữ liệu đã gắn không bị bỏ phí.

## Cách sửa

- Đổi nhãn, câu giải thích, thứ tự, hoặc tắt một tiêu chí (`active = false`): sửa thẳng dòng trong
  bảng, không cần deploy.
- Đổi **nghĩa** của một tiêu chí, hoặc thêm bớt sau khi đã có đánh giá: thêm bộ `version` mới.
  API luôn trả version lớn nhất đang bật. Không dùng lại mã cũ cho nghĩa khác.
