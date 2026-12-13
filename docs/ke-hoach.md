# Kế hoạch pilot Cầu Giấy: bản một người làm

Dựa trên bản chốt ngày 04/12/2026 (4 vai A, B, C, D, nay một người giữ cả bốn). Thiết kế chi tiết ở
[design.md](../design.md).

## Cách làm khi chỉ có một người

- Một việc một lúc, theo đúng thứ tự dưới. Xong là có test, có commit, rồi mới sang việc kế.
- Hai luồng song song: **code** làm tuần tự; **đi thu dữ liệu và rủ người đánh giá** làm đều mỗi
  tuần, bắt đầu ngay từ Phase 1, vì đây là phần lâu nhất và code không rút ngắn được.
- Bước nào trễ quá một tuần thì cắt phạm vi, không dời mốc pilot.
- Tài liệu giữ ít: design.md (kiến trúc), file này (việc), [taxonomy-v1.md](taxonomy-v1.md),
  [danh-gia-tim-kiem.md](danh-gia-tim-kiem.md). Đặc tả API xem ở `/docs` của FastAPI.

## Hiện trạng so với bản chốt (đối chiếu code ngày 04/12/2026)

| Mảng | Đã có | Còn thiếu |
| --- | --- | --- |
| Giao diện | Bản đồ, ghim, chi tiết quán, lọc, trợ lý, "Muốn đi" và "Đã đi", chia sẻ link quán, danh sách đặt tên và link chia sẻ, báo thông tin sai, so sánh quán, 3 câu lúc mới vào, quản lý sở thích | Kiểm trên điện thoại thật |
| Tìm kiếm | Tìm tên không dấu, tìm theo tiêu chí tick, PostGIS, `POST /search` hiểu câu chữ và chịu gõ sai | Dữ liệu đặc điểm và giá để lọc; trợ lý dùng phần đọc câu |
| Đánh giá | Cần đăng nhập, nửa sao, ảnh (xoá EXIF), duyệt tay, mỗi tài khoản một đánh giá mỗi quán, chấm theo tiêu chí, sửa đánh giá đã gửi | Nút báo cáo, nhật ký thao tác admin |
| Xếp hạng | Điểm theo tiêu chí kiểu Bayes, giảm theo thời gian, theo gu, có lý do | Tách rõ Quality, Trust, Relevance; chừa chỗ cho quán mới; bộ tình huống kiểm thử |
| Xã hội | Theo dõi, bảng tin, hồ sơ công khai (mặc định kín), % hợp gu, người cùng gu đứng trước | Đưa gu vào xếp hạng quán kèm trần trọng số |
| Trợ lý | SSE, nút dừng, giới hạn lượt, ghi token và chi phí | Phân loại ý định, báo đang chạy bước nào, chạy tool song song, tự chuyển sang tìm thường khi AI lỗi, giới hạn theo tiền |
| Số liệu | Lượt xem và chỉ đường gộp theo quán, tương tác của người dùng, log lượt tìm, đo chỉ tiêu pilot | Số đo của trợ lý, Precision@5 |
| Vận hành | Docker, CI, health check, Compose production, HTTPS, sao lưu đã thử khôi phục trên máy | Chạy trên máy chủ thật, Sentry, worker chạy định kỳ |

Bảng trên ghi hiện trạng lúc bắt đầu, trừ các dòng Giao diện, Đánh giá, Xã hội và Số liệu đã cập nhật. Hai chỗ bản chốt đã cũ: migration lúc đó ở **0012** (không phải 0008), và chỉ mục "mỗi người một đánh
giá" đã tính theo tài khoản từ migration 0009. Giữ quyết định trước đó là **đánh giá cần đăng nhập**,
nên không cần chỉ mục cho khách theo mã máy.

## Phase 0: ổn định (07 đến 13/12)

- [x] Đối chiếu repo và database
- [x] Commit phần còn treo
- [x] Định danh: IP sau reverse proxy, tách khoá băm, production thiếu khoá thì dừng
- [x] `/geocode`: nhớ câu trả lời và giới hạn lượt
- [x] CI: chạy trên nhánh `phase-*`, thử migration trên database trống cả hai chiều
- [x] Bộ 50 truy vấn và số đo baseline
- [x] Review Taxonomy v1 trong database
- [x] Duyệt [taxonomy-v1.md](taxonomy-v1.md) (04/12/2026)
- [x] Push nhánh và thấy CI xanh trên GitHub

Phase 0 xong ngày 04/12/2026.

## Thứ tự đang làm

Ngày 04/12/2026 chốt thêm: dựng app sao cho **sớm đưa lên máy chủ rồi nhờ mọi người vào đánh giá**.
Nên phần đánh giá và đóng gói triển khai được kéo lên trước các phase dưới.

- [x] Đánh giá theo tiêu chí, sửa đánh giá đã gửi, hồ sơ tiêu chí của quán, link nhờ đánh giá,
  tín hiệu cho người duyệt, nhãn đội khảo sát
- [x] Gói triển khai: Docker Compose production, HTTPS, sao lưu và thử khôi phục (trên máy, chưa trên
  máy chủ thật), trang quyền riêng tư. Hướng dẫn: [trien-khai.md](trien-khai.md)
- [ ] **Bạn** thuê máy chủ, mua tên miền và làm theo hướng dẫn
- [x] `POST /search`: không có kết quả 50% xuống 28%, phần còn lại thiếu dữ liệu
  ([số đo](danh-gia-tim-kiem.md))
- [x] Báo thông tin sai, báo cáo và chặn người dùng, nhật ký thao tác quản trị
- [x] Công cụ nhập dữ liệu tại chỗ (`/admin/tai-cho`), ghi nguồn và ngày kiểm
- [ ] **Bạn** đi thu dữ liệu bằng trang đó (cần máy chủ có HTTPS để điện thoại cho định vị)
- [x] Log lượt tìm và số đo pilot (tab "Số đo" ở `/admin`)
- [x] Danh sách đặt tên và link chia sẻ
- [x] Kiểm tra chất lượng dữ liệu (tab "Số đo" ở `/admin`)
- [x] % hợp gu và gợi ý người cùng gu (từ 3 quán cùng đánh giá)
- [x] So sánh 2 đến 3 quán
- [x] Câu hỏi lúc mới vào, xem, sửa, tắt và xoá sở thích
- [x] Bản đồ sáng, cỡ chữ và biểu tượng theo mẫu (04/12/2026)
- [x] Thích và không thích, trang quán theo đánh giá, địa chỉ có phường, trợ lý hỏi rõ trước khi gợi ý
- [ ] Trợ lý: phân loại ý định, báo bước đang chạy, chuyển sang tìm thường khi AI lỗi, trần chi phí

## Phase 1: nền sản phẩm (14/12 đến 03/01)

Theo thứ tự:

1. ~~**`POST /search`**~~ (xong; trợ lý vẫn tìm theo tiêu chí qua cùng dịch vụ): một service cho ô tìm, bộ lọc và trợ lý. Tách chữ chỉ vị trí và loại quán,
   chịu gõ sai bằng `pg_trgm`, lọc và phân trang trong SQL. Xong khi nhóm vị trí và gõ sai trong bộ
   50 câu có kết quả đúng và các nhóm tên, món không tụt.
2. ~~**Công cụ nhập dữ liệu tại chỗ**~~ (xong, làm sớm hơn bản chốt): trang cho điện thoại để đứng ở quán và
   bấm giờ mở cửa, mức giá, đặc điểm theo taxonomy, ghi nguồn và ngày xác minh. Không có nó thì bộ
   lọc không có gì để lọc.
3. **Đi thu dữ liệu** (luồng song song, từ đây tới hết pilot): chọn 200 quán mục tiêu, mỗi tuần một
   lượng cố định.
4. ~~**Kiểm tra chất lượng dữ liệu**~~ (xong phần chạy tay ở `/admin`; hẹn giờ làm sau khi có máy
   chủ): trùng quán, giờ sai, dữ liệu cũ, tên dính số điện thoại.
5. ~~**Log lượt tìm**~~ (xong): `search_sessions`, `search_impressions` (kèm lý do và phiên bản xếp
   hạng), sự kiện bấm, lưu, chỉ đường gắn với phiên.
6. ~~**Danh sách đặt tên và link chia sẻ**~~ (xong); "Muốn đi", "Đã đi" thành hai danh sách mặc định.
7. ~~**Báo thông tin sai**~~ (xong; một bảng `reports` chung cho quán, đánh giá, người).

## Phase 2: đánh giá, tin cậy, xếp hạng (04 đến 24/01)

1. ~~Đánh giá theo tiêu chí, sửa được đánh giá đã gửi (sửa thì duyệt lại)~~: xong, tiêu chí lưu trong
   cột `reviews.criteria`, không cần bảng riêng.
2. Hàng chờ kiểm duyệt có lý do: xong (tín hiệu tính lúc đọc). Nhật ký thao tác admin: xong.
3. Hồ sơ tiêu chí của quán: xong. Còn xếp hạng tách ba loại điểm và bộ tình huống kiểm thử.
4. Trợ lý: phân loại ý định, báo bước đang chạy, chuyển sang tìm thường khi AI lỗi, trần chi phí.

## Phase 3: pilot (25/01 đến 05/02, nghỉ Tết, 15/02 đến 07/03)

1. Đưa lên máy chủ thật theo [trien-khai.md](trien-khai.md), thử khôi phục trên chính máy đó, thêm
   theo dõi lỗi. Nên xong trước 25/01.
2. ~~% hợp gu~~, ~~so sánh quán~~, ~~câu hỏi lúc mới vào~~ (xong, làm sớm).
3. Đo chỉ tiêu mỗi tuần.

## Rủi ro lớn nhất: chỉ tiêu số 1

"200 quán, mỗi quán ít nhất 5 đánh giá thật đã duyệt, không tính đội ngũ" là **1000 đánh giá** của
người ngoài. Với 100 người đánh giá là mỗi người 10 bài, và một mình bạn vừa rủ người vừa duyệt hết.
Hiện database có 0 đánh giá. Nếu giữ nguyên ngưỡng, khả năng cao pilot trượt chỉ tiêu này dù code
xong đúng hạn.

**Đã xử lý ngày 13/12/2026:** hạ ngưỡng xuống **60 quán, mỗi quán 5 đánh giá (300 bài)**, giữ nguyên
ngày pilot. Số nằm ở `TARGET_PLACES` trong [metrics.py](../api/app/services/metrics.py) (trước là 200);
muốn đổi lại thì sửa một chỗ đó. Chỉ tiêu "đủ 5 đánh giá" vẫn tính theo khung Cầu Giấy.

Số đo chỉ tính lượt tìm và đánh giá từ ngày đặt ở `PILOT_STARTS_ON` (`deploy/.env`), để lượt thử lúc
làm app không lẫn vào. Điền ngày mời người đầu tiên, và đánh dấu tài khoản của bạn là "đội khảo sát".

## Trước khi mở cho người ngoài

- Tài khoản hiện chỉ nhận từ 16 tuổi. Muốn nhận người 15 tuổi thì phải có đồng ý của phụ huynh;
  rà soát pháp lý.
- Chưa khoá được tài khoản vi phạm (mới gỡ đánh giá và chuyển hồ sơ về kín).
- Đăng nhập Google cần OAuth client ID.
- Duyệt 3 link bằng chứng đang chờ ở `/admin`.
