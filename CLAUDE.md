# appfood

Trợ lý gợi ý quán ăn và cafe ở Hà Nội. Thiết kế hệ thống: [design.md](design.md) (mục 17 và 18 nói
về màn hình chính và trợ lý). Cách chạy và kiểm tra: [README.md](README.md).

Không tạo `DESIGN.md` ở gốc repo: Windows không phân biệt hoa thường nên sẽ ghi đè `design.md`.
Tài liệu thiết kế giao diện nếu cần thì đặt tên khác.

## UI Design Brief

### Người dùng và giọng điệu

- Gen Y và Gen Z ở Hà Nội (từ 15 tuổi), dùng điện thoại, thường một tay, ngoài đường.
- Giọng **trẻ, ấm, ngon miệng**: như đứa bạn sành ăn, câu ngắn, xưng "mình" và gọi "bạn".
- Chữ trên giao diện là tiếng Việt có dấu. Nút ghi đúng việc nó làm ("Tìm quán", "Ghim ở đây").
- Không bịa dữ liệu. Chưa có thì ghi là chưa có ("Chưa rõ giờ mở cửa", "Chưa có điểm đánh giá").
  Tiêu chí đoán từ tên quán phải ghi là đoán.

### Màn hình chính

Mobile-first, thiết kế ở **375 px** trước, rồi mới mở rộng.

| Thành phần | Yêu cầu |
| --- | --- |
| Màn đầu | Chưa ai hỏi gì thì không bày danh sách hay ghim: chỉ ô tìm kiếm, khung dưới "Bạn đang tìm gì?" (5 loại, "Quanh tôi", "Chọn khu vực") và lối vào trợ lý, gu |
| Hỏi trước | Chọn vùng, quán ăn hay cafe mà chưa nói nhu cầu thì chưa bày quán: hỏi trước, "Tự xem cả danh sách" là lựa chọn phụ. Loại khác (xăng, thuốc, tiện lợi) hiện luôn |
| Lý do gợi ý | Mỗi gợi ý nói vì sao đứng ở đó (điểm từng phần, so với quán dưới). Không khớp gì thì nói thẳng |
| Lối vào trợ lý | Điện thoại: thanh đáy "Khám phá", "Hỏi trợ lý", "Gu của bạn" (ẩn khi đang ghim hoặc chỉ đường). Máy tính: đáy khung bên trái |
| Chỉ đường | Trong app, không đẩy sang Google Maps. Chỉ hỏi quyền vị trí khi người dùng bấm; bị từ chối thì cho đi từ điểm ghim hoặc giữa khu. Nói rõ vị trí được gửi tới đâu |
| Đánh giá | Ảnh tại quán và số sao kèm số lượt; chờ duyệt mới hiện |
| Bản đồ | Full màn hình, MapLibre GL. Nền sáng và nền tối riêng (đổi qua `NEXT_PUBLIC_MAP_STYLE`; nền Goong cần key bản đồ, hiện dùng OpenFreeMap). Ghi nguồn luôn nhìn thấy được |
| Thanh tìm kiếm | Nổi trên bản đồ, tìm tên không dấu, cho biết đang xem vùng nào |
| Chọn vùng | Không có thanh trượt hay vòng bán kính thường trực. Người dùng chọn vị trí của mình, một quận, hoặc ghim một điểm; chỉ khi dùng vị trí hoặc ghim mới chọn bán kính, kèm loại nơi muốn đi |
| Ghim | Long-press để thả (chuột phải trên máy tính), luôn có nút "Ghim" thay thế |
| Bottom sheet | Danh sách quán, 3 nấc: thu gọn, nửa màn hình, toàn màn hình. Không che thanh tìm kiếm |
| Chi tiết quán | Điện thoại: hiện trong sheet, "Lưu", "Không hợp", "Chỉ đường" nằm cố định ở đáy sheet. Máy tính: khung bên phải. Chọn quán thì bản đồ nhảy tới |
| Nói tên chỗ | Trợ lý nhận ra địa danh thì dừng lại: bản đồ tới đó, người dùng ghim đúng điểm (1/3), chọn bán kính (2/3), nói muốn tìm gì (3/3) rồi mới được hỏi sâu theo điều vừa kể. Luôn có "Bỏ qua gợi ý, tự tìm theo ý này" |
| Gu của bạn | Gợi ý lai (design.md mục 19). Chỉ ghi nhớ sau khi người dùng đồng ý; nói rõ đang đoán từ đâu, chưa đủ dữ liệu thì nói chưa đủ; xoá được |
| Drawer chat | Mở bằng nút "Hỏi trợ lý". Mở đầu "Chào bạn, bạn cần thông tin gì?", hỏi 3 đến 4 câu sát nhu cầu, đáp án là nút chạm, chọn được nhiều và có ô gõ thêm |
| Phiếu của bạn | Gom mọi điều đang lọc (vùng, loại, mong muốn) thành một tờ phiếu, gỡ được từng dòng. Luôn thấy được khi có điều đang lọc |
| Form tick tiêu chí | Chỉ mở khi người dùng muốn tự chọn (hoặc khi chat chưa bật). Danh sách tag lấy từ `GET /tags` |

### Loại địa điểm, mức nổi bật, vùng đông

- Màu theo loại: quán ăn đỏ, cafe vàng, trạm xăng xanh dương, hiệu thuốc xanh lá, tiện lợi xanh
  mòng két. Luôn kèm biểu tượng và chữ. Hàng chip loại vừa là bộ lọc vừa là **chú thích**.
- Số trên biển chỉ có ở gợi ý đã xếp thứ tự. Xem tự do thì biển mang biểu tượng loại (và điểm nếu
  có); "+N" là còn N quán gộp ngay đó.
- Khi người dùng đã chọn loại hoặc vùng mà chưa nói nhu cầu, quán điểm cao và nhiều lượt đánh giá nổi hơn: biển to có tên và
  số sao, quán còn lại là biển nhỏ. Điểm ít lượt bị kéo về trung bình. Chưa có đánh giá thì không
  vẽ sao.
- Vùng đông: ghim che nhau thì quán thấp hơn gộp vào biển cao hơn thành "+N"; chạm để phóng to.
  Không để nhãn đè lên nhau.

### Phong cách: Biển tên phố

Lấy từ biển tên phố tráng men và biển quán sơn tay ở Hà Nội. Ghim và tiêu đề là tấm biển: nền màu
đặc, viền trắng lót trong. Mượn thêm tờ phiếu gọi món cho "Phiếu của bạn": mép răng cưa, dấu tick.

Không giống template. **Không gradient tím**, không gradient trang trí, không kính mờ, không dãy
thẻ icon giống hệt nhau, không emoji thay icon, không nhãn viết hoa giãn chữ phía trên tiêu đề.

Token khai báo trong `web/app/globals.css`, component chỉ dùng token:

| Token | Sáng | Tối | Dùng cho |
| --- | --- | --- | --- |
| `primary` (men xanh) | `#12469B` | `#2A62C9` | Nút chính, ô tìm kiếm; chữ trắng |
| `sign` (vàng biển) | `#FFC72C` | `#FFC72C` | Đang chọn, cafe; chữ mực |
| `food` (đỏ chữ quán) | `#C62828` | `#D93A3A` | Quán ăn; chữ trắng |
| `fuel` | `#1565C0` | `#1F6FC4` | Trạm xăng |
| `pharmacy` (lá sấu) | `#1E7A4C` | `#1E7C4E` | Hiệu thuốc, đang mở |
| `store` | `#0E7480` | `#0F7A85` | Cửa hàng tiện lợi |
| `background` | `#EEF2F5` | `#0E1730` | Nền |
| `card` | `#FFFFFF` | `#172447` | Sheet, khung, drawer |
| `foreground` | `#14213D` | `#EEF2F5` | Chữ chính |

Giao diện sáng, tối: theo hệ thống, người dùng đổi được và được nhớ. Màu không phải tín hiệu duy
nhất. Chữ đạt WCAG AA ở cả hai chế độ.

Bo góc: biển và ghim 6 px, nút 8 px, sheet và khung 14 px, phiếu 2 px.

Motion: thả ghim thì biển cắm xuống và rung một nhịp (220 ms). Sheet, khung trượt 180 ms, không
nảy. Không hiệu ứng xuất hiện hàng loạt.

### Chữ

- Tiêu đề, tên quán, biển: **Barlow Condensed** 600 và 700 (`font-heading`).
- Nội dung, nút, form: **Be Vietnam Pro** (`font-sans`).
- Nạp bằng `next/font/google` với `subsets: ["latin", "vietnamese"]`.
- Chữ nội dung tối thiểu 14 px, ô nhập 16 px (tránh iOS tự phóng to).
- Không đặt `line-height` dưới 1.25 hay viết hoa toàn bộ câu dài: dấu tiếng Việt bị cắt, khó đọc.
  Thử với chuỗi "Phở Bò Nam Định, Quán Ỷ Lan, ĐƯỜNG NGUYỄN KHÁNH TOÀN".

### Stack

- Next.js (App Router), Tailwind CSS 4, **shadcn/ui** (base Radix, `web/components.json`), TanStack
  Query, MapLibre GL.
- Dùng **shadcn MCP** (cấu hình ở `.mcp.json`) để tìm, xem ví dụ và lấy lệnh cài component trước khi
  tự viết. Màu và bo góc của shadcn đi theo token ở trên.
- `/` là màn bản đồ mới, nối API thật (tìm quán, trợ lý, đánh giá, chỉ đường). Quán chưa có đánh
  giá thì không vẽ sao. Màn cũ (bảng tick đầy đủ, gửi link) còn ở `/ban-cu` cho tới khi màn mới có
  đủ.
- Bản đồ dựng DOM bằng tay (ghim): chỉ gán dữ liệu quán qua `textContent`.

### Thao tác và khả năng tiếp cận

- Vùng chạm tối thiểu 44 x 44 px. Không có thao tác chỉ làm được bằng hover.
- Long-press và kéo luôn có nút thay thế ("Ghim", mức bán kính).
- Dùng được bằng bàn phím, thấy rõ focus; tôn trọng `prefers-reduced-motion`.
- Chừa safe area ở đáy; bàn phím điện thoại không che ô chat.
- Mỗi màn hình có đủ trạng thái đang tải, rỗng, lỗi.

### Bắt buộc kiểm bằng Playwright

Mọi thay đổi giao diện phải được chạy thật và kiểm ở **375 x 812** và **1280 x 800** trước khi báo
xong:

1. Mở trang, đi hết luồng vừa sửa (bấm, gõ, long-press nếu liên quan).
2. Chụp ảnh ở cả hai cỡ và **mở ảnh ra xem**: chữ bị cắt, tràn ngang, thành phần che nhau, dấu
   tiếng Việt.
3. Không có lỗi trong console hay `pageerror`.
4. Ở 375 px, `document.documentElement.scrollWidth` không lớn hơn 375.

Nếu không có Playwright MCP thì viết script Playwright tạm, không commit. Máy thiếu Chromium của
Playwright thì dùng Edge (`channel="msedge"`). Không kiểm được thì nói rõ, không coi là đã xong.
Báo cáo ghi cỡ màn hình đã thử và những gì chưa thử.
