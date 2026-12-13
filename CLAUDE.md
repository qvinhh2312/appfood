# Ngõ Ngon (repo appfood)

Trợ lý gợi ý quán ăn và cafe ở Hà Nội. Thiết kế hệ thống: [design.md](design.md) (mục 17 và 18 nói
về màn hình chính và trợ lý, mục 23 về tài khoản, mục 26 là bố cục và theo dõi gu, mục 38 là thích, không thích, trang quán và cách trợ lý hỏi mới nhất). Cách chạy và kiểm tra: [README.md](README.md).
Việc đang làm, thứ tự các bước và chỉ tiêu pilot: [docs/ke-hoach.md](docs/ke-hoach.md); một người làm
cả dự án. Triển khai: [docs/trien-khai.md](docs/trien-khai.md). Sửa việc app lưu hay gửi dữ liệu thì
sửa luôn trang `/rieng-tu` (`web/app/rieng-tu/page.tsx`).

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
| Màn đầu | Bản đồ full màn có sẵn ghim quán ăn, cafe, photobooth quanh chỗ bạn đứng (lần mở đầu hỏi quyền vị trí một lần; không cho hay ở ngoài vùng thì quanh giữa Cầu Giấy), chưa bày danh sách. Vùng mặc định là "Quanh bạn", không cố định một khu. Dưới đáy: viên "Bạn cần gì?" kèm logo (mở trợ lý), hàng lọc "Mọi người", "Đang mở", "Quanh tôi" (lối khám phá chính), rồi thanh biểu tượng 3D. Người mới thấy thêm thẻ "Kể gu trong 3 câu" (đi để làm gì, mức chi, không gian), bỏ qua được và chỉ mời một lần. Chạm ghim mở thẳng quán, không đổi vùng, không tự thêm điều lọc; đóng quán là về màn đầu. Chấm vinh danh (nếu có) vẫn hiện |
| Hỏi trước | Chọn vùng, quán ăn hay cafe mà chưa nói nhu cầu thì chưa bày quán: hỏi trước, "Tự xem cả danh sách" là lựa chọn phụ. Loại khác hiện luôn |
| Cần gấp | Xăng, thuốc, tiện lợi tự đặt bán kính 2 km (bệnh viện 5 km), đang mở xếp trước, trong đó nơi có người kiểm, có đánh giá hoặc từ hai nguồn cùng ghi đứng trước rồi tới gần hơn (bệnh viện vẫn theo độ gần), nói rõ "mới một nguồn ghi"; chưa rõ giờ ghi riêng; không có nơi chắc chắn mở thì nói thẳng, hỏi mở rộng, người dùng chọn bán kính. Trong chat: ốm thì hỏi nặng hay nhẹ; nặng chỉ bệnh viện kèm gọi 115; không chẩn đoán. Quán nhiều cơ sở thì cho chọn trước khi chỉ đường |
| Lý do gợi ý | Mỗi gợi ý nói vì sao đứng ở đó (điểm từng phần, so với quán dưới, điểm đánh giá từng tiêu chí) và "Đọc hết và cách xếp" nói công thức bằng lời thường. Chỉ quán có bằng chứng khớp ít nhất một điều cần tìm mới là gợi ý; không có thì nói thẳng, đưa "Tự xem cả danh sách" (giữ đúng loại), không lấy quán khác lấp chỗ. Người dùng bỏ hết điều cần tìm thì danh sách ghi "Chưa lọc theo gu nào", không gọi là gợi ý |
| Nơi chưa ai kiểm | Chưa có người kiểm, chưa có đánh giá thì trang nơi đó ghi "Chưa ai kiểm nơi này còn ở đó" (nơi chỉ có trong danh sách trên web của chuỗi thì nói thêm chuỗi có thể chưa gỡ), kèm "Tới nơi không thấy? Báo mình" chọn sẵn lý do. Dòng nguồn ghi bộ dữ liệu gốc và ngày của nguồn; ngày app lấy về không được gọi là ngày cập nhật. Địa chỉ đã biết phường mới thì bỏ phường cũ và cấp quận |
| Đo khoảng cách | Danh sách, trang quán và bảng so sánh luôn nói km tính từ đâu. Mặc định là điểm đang tìm (ghim, tên chỗ, vị trí khi đang tìm quanh bạn); chạm để trả lời "Bạn di chuyển từ đâu?": dùng vị trí của tôi hoặc gõ địa chỉ. Không tự lấy vị trí để đổi con số. Km là đường chim bay; địa chỉ chỉ định vị được tới đường thì ghi "giữa đường …" và "ước chừng". Điểm đi không lưu, tải lại là hết |
| Một chỗ cho gợi ý | Gợi ý chỉ nằm ở danh sách (sheet, khung trái). Khung chat không bày lại danh sách, điện thoại có nút "Xem N quán gợi ý" ở đáy chat. Không có mục "Quán khác quanh đây" dưới gợi ý |
| Câu hỏi phụ thuộc | Câu trả lời quyết định loại chỗ (photobooth hay quán đẹp) thì hỏi riêng câu đó. Chọn photobooth thì tìm theo vị trí ngay, nói rõ chưa có dữ liệu kiểu máy, giá, phụ kiện |
| Lối vào trợ lý | Đáy màn, mọi cỡ: nút "Gu" riêng bên trái, hộp 7 loại nơi cuộn ngang ở giữa, nút "Trợ lý" (viền hồng) riêng bên phải. "Xếp hạng" nằm cạnh thanh tìm kiếm. Rê chuột hay tab tới biểu tượng nào thì nó nổi lên mượt (tắt khi `prefers-reduced-motion`). Hộp loại thay hàng chip loại và cũng là chú thích. Chạm lại loại đang xem là về màn đầu. Ẩn khi đang ghim, chỉ đường, hoặc (điện thoại) đang xem một quán |
| So sánh quán | Chọn 2 đến 3 quán ngay trên danh sách, xem cạnh nhau; chưa nói đi từ đâu thì hỏi ngay trong bảng, chọn rồi mới so km; ô chưa có số liệu ghi rõ là chưa có, không chấm quán nào hơn |
| Chỉ đường | Trong app, không đẩy sang Google Maps. Trong lúc chờ tuyến, khung nhìn ôm điểm đến và chỗ bạn, không nhảy về khu mặc định. Chỉ hỏi quyền vị trí khi người dùng bấm; bị từ chối thì cho đi từ điểm ghim hoặc giữa khu. Nói rõ vị trí được gửi tới đâu |
| Hỏi nối tiếp | Sau thẻ tìm nơi cần gấp, "có chắc nó mở không", gọi tên một nơi trong thẻ, "xa hơn", "5 km" trả lời từ chính thẻ đó, giữ chỗ và bán kính, không hỏi lại. Thẻ chi tiết nói giờ ghi, đã có người kiểm chưa, nguồn, ngày cập nhật và lời khuyên; không đưa phần trăm tin cậy vì chưa có số liệu. Câu khác thì gửi trợ lý kèm mã các nơi vừa bày |
| Đánh giá | Cần đăng nhập. Chấm nửa sao (chạm lại ngôi sao vừa chọn để bớt nửa), chấm nhanh từng tiêu chí (Tốt, Không tốt, bỏ trống; lấy từ `GET /review-criteria`), một mức đã trả, viết ngắn, ảnh tại quán; số sao kèm số lượt; chờ duyệt mới hiện, sửa thì duyệt lại. Trang quán bày kiểu Google Maps: điểm lớn, cột số đánh giá theo 5 mức sao, khen chê theo tiêu chí (chỉ từ đánh giá đã duyệt), xếp "Hữu ích nhất" (mặc định), "Mới nhất", "Sao cao", "Sao thấp", mỗi bài có nút "Hữu ích" (cần đăng nhập, không bấm cho bài của mình). "Nhờ người đã đến đánh giá" chép link `/?quan=<id>&viet=1` mở thẳng form. Form chỉ bày 4 tiêu chí đầu, còn lại bấm mới mở; nút gửi dính đáy hộp |
| Chấm quán đã đến | Trang `/cham` (link gửi bạn bè, có ở nút cá nhân): gõ tên quán cả thành phố hoặc bấm tìm quanh chỗ đang đứng, chấm, gửi, sang quán kế; đếm số quán đã chấm và trạng thái duyệt. Cần đăng nhập |
| Bạn bè | Theo kiểu Letterboxd: bảng tin đánh giá của người mình theo dõi, người để hồ sơ công khai (người hợp gu rồi tới ai trùng quán với bạn đứng trước; % hợp gu chỉ hiện khi đủ 3 quán cùng đánh giá), trang cá nhân (đánh giá, quán ruột nhất, cách chấm sao). Bản đồ ghim quán của họ bằng chữ cái đầu tên. Hồ sơ mặc định kín, chỉ công khai khi tự bật, và nói rõ ai thấy gì. Quán thích, không thích, ghi chú, lịch sử hỏi không bao giờ hiện |
| Bản đồ | Full màn hình, MapLibre GL, nền sáng gần trắng (đường trắng viền mảnh, nước và cây xanh nhạt, nhà mờ) và nền tối trung tính, tô lại trên style OpenFreeMap (đổi qua `NEXT_PUBLIC_MAP_STYLE`, khi đó giữ màu của nền). Tên đường tiếng Việt. Ghi nguồn luôn nhìn thấy được |
| Thanh tìm kiếm | Viên mực nổi trên bản đồ (máy tính dài khoảng 1,5 lần khung danh sách cũ), tìm tên không dấu và đọc cả câu (`POST /search`: "cafe gần Duy Tân", "mở sau 22h"); danh sách ghi "Mình hiểu: …", gõ sai thì nói đây là tên gần giống, không khớp thì nói thẳng và đưa "Tự xem cả danh sách", cho biết đang xem vùng nào. Máy tính: bên trái "Bạn bè", bên phải "Xếp hạng", nút cá nhân ở góc phải. Điện thoại: bên phải là "Xếp hạng" và nút cá nhân, "Bạn bè" nằm trong cột công cụ bản đồ. Công cụ bản đồ (sáng tối, ghim, vị trí) là nút 48 px đảo màu, viền rõ. Điện thoại đang xem một quán thì thanh ghi tên quán kèm nút đóng |
| Thêm quán | Nút "Thêm quán" ngay dưới thanh tìm kiếm (điện thoại; máy tính ở hàng trên, cạnh "Xếp hạng") và câu "tôi muốn đánh giá quán mới" trong chat mở form: tên, loại, chỗ đứng (chạm bản đồ hoặc vị trí), sao, lời, hợp với ai, giờ mở, ảnh. Cần đăng nhập. Trùng tên trong 50 m thì cho đối chiếu quán đó rồi mới quyết là cùng quán hay quán mới; quán mới chờ người quản trị duyệt ở `/admin` (tab "Quán mới"), chưa duyệt không hiện trên bản đồ. Loại nơi: Cafe, Quán ăn hoặc Khác (người dùng tự ghi, admin chọn loại thật khi duyệt). Chỗ quán và địa chỉ gộp một mục: gõ địa chỉ thì gợi ý để chọn; chọn trên bản đồ, vị trí của tôi hay nhập toạ độ thì bản đồ đọc ra địa chỉ và hỏi "Vị trí của bạn có phải …?", sai thì chỉnh lại vị trí; chưa xác nhận thì chưa đi tiếp. Sao hiện chữ theo thang từng nửa sao (Rất tệ, Tệ, Khá tệ …), không hiện số; không hỏi mức giá; "Hợp để làm gì" theo loại (loại khác thì tự ghi); "Bạn thấy sao?" có tick Tốt/Không tốt theo tiêu chí của loại, kèm gợi ý nên kể gì. Có ô để lại cách liên lạc (chỉ admin thấy). Xem quán trùng tên trên bản đồ thì hộp ẩn đi, có nút "Quay lại phiếu", thông tin đã điền còn nguyên. Phiếu đã gửi nằm ở hồ sơ, mục Đánh giá; còn chờ duyệt thì sửa được |
| Chọn vùng | Gõ tên quán khi chưa chọn vùng thì hiện mọi quán khớp cả thành phố, gần trước; chọn vùng sau mới khoanh lại. Không có thanh trượt hay vòng bán kính thường trực. Người dùng chọn vị trí của mình, một khu (Cầu Giấy, Phố cổ, Đống Đa, Hoàn Kiếm, Ba Đình, Hai Bà Trưng, Tây Hồ, Thanh Xuân, Long Biên, Gia Lâm), hoặc ghim một điểm; chỉ khi dùng vị trí hoặc ghim mới chọn bán kính, kèm loại nơi muốn đi |
| Ghim | Long-press để thả (chuột phải trên máy tính), luôn có nút "Ghim" thay thế |
| Bottom sheet | Danh sách quán, 3 nấc: thu gọn, nửa màn hình, toàn màn hình. Không che thanh tìm kiếm |
| Chi tiết quán | Điện thoại: trong sheet; máy tính: khung bên phải. Thứ tự: biểu tượng 3D và tên viết hoa; điểm trung bình kèm số lượt (chưa có thì nói chưa có); địa chỉ đầy đủ tới phường và Hà Nội (cấp quận đã bỏ); loại và giờ mở; ảnh từ người đã đến, bài được thấy hữu ích và viết cụ thể đứng trước; bảng đánh giá. Không hiện ai đã lưu quán. "Thêm vào danh sách" và ghi chú nằm dưới đánh giá. "Chỉ đường", "Chia sẻ", nút thích, nút không thích nổi ở đáy. Chọn quán thì bản đồ nhảy tới. Link `/?quan=<id>` mở thẳng quán |
| Nói tên chỗ | Trợ lý nhận ra địa danh thì dừng lại: bản đồ tới đó, người dùng ghim đúng điểm (1/3), chọn bán kính (2/3), nói muốn tìm gì (3/3) rồi mới được hỏi sâu theo điều vừa kể. Luôn có "Bỏ qua gợi ý, tự tìm theo ý này" |
| Lý do theo đánh giá | Gợi ý nói số sao, số lượt, và người tick giống bạn chấm từ 4 sao bao nhiêu phần (từ 3 người mới tính %) |
| Xếp hạng | Hai bước: chọn mục (Cafe, Quán ăn, Nhà hàng chia theo tên và phải ghi rõ, Photobooth), rồi mới xem bảng. Lọc theo thời gian (Tuần 7 ngày, Tháng 30 ngày, Tổng) và phạm vi (cả Hà Nội, một khu, vùng điểm đang xem); quán đủ 5 điểm mới lên bảng; nói công thức điểm và số đếm từng quán; chưa có dữ liệu thì nói chưa có |
| Chấm vinh danh | Quán ăn, cafe, photobooth được từ 3 người chấm 4 sao trở lên trong 30 ngày (trung bình từ 4), tối đa 3 quán mỗi loại trong vùng: chấm phát sáng theo màu loại, có chú thích, chạm mở chi tiết kèm số liệu. Chưa đủ đánh giá thì không có chấm nào. Tắt chuyển động khi `prefers-reduced-motion` |
| Vị trí của bạn và ghim | Phải phân biệt được bằng hình: vị trí là chấm xanh dương viền trắng có quầng, luôn hiện khi đã biết; điểm ghim chỉ là biểu tượng ghim đỏ, không chữ. Vùng đã chọn viền rõ, phóng tới, bên ngoài làm mờ |
| Gu | Không liệt kê hết quán thích ngay: trước là các dòng danh sách ("Đã thích" và danh sách tự đặt), rồi "Sở thích của bạn" điền ngay tại đó (chưa kể gì thì mở sẵn). Mở "Đã thích" mới thấy từng quán kèm giờ bấm thích, ghi chú sửa và xoá được; không chèn thêm gợi ý hay chấm vinh danh. Bấm thích (nút đỏ) xong thì mời cho quán vào một danh sách. Quán không thích nằm ở mục gập riêng, bỏ được. Cả hai chỉ mình bạn thấy, và quán không thích không được gợi ý lại (kể cả khi tắt gợi ý theo gu). Chỉ ghi nhớ sau khi người dùng đồng ý; xoá được |
| Danh sách | Mục "Danh sách của bạn" ở đầu "Gu"; mở một danh sách thì bản đồ chỉ ghim quán trong đó, kèm giờ thêm. Nút "QUAY LẠI" và nút quay lại của máy trả về đúng chỗ vừa mở; đổi tên bằng icon bút cạnh tên. Mặc định riêng tư; "Tạo link chia sẻ" phải nói rõ ai thấy gì. Link `/?ds=<mã>` xem được không cần đăng nhập, người nhận báo cáo được |
| Khung chat | Không khoá màn hình: vẫn dùng bản đồ, ô tìm, hàng loại (máy tính cả danh sách và chi tiết). Tiêu đề "Trợ lý ăn chơi" viết hoa, dưới là hai ô "Chat ngay" và "Lịch sử". Câu "Chào bạn, hôm nay mình đi đâu nhỉ?" nằm giữa khung, dưới không có gì thêm, ẩn sau tin đầu tiên. Giọng như hai người bạn. Câu chỉ kể tâm trạng ("buồn ngủ", "chán quá") thì đồng cảm và hỏi rõ thêm, không gợi ý. Hỏi 3 đến 4 câu sát nhu cầu, câu đủ nghĩa, đáp án là nút chạm cụ thể (không có đáp án "cái nào cũng được", đã có "Bỏ qua câu này" và "Gợi ý luôn"), chọn được nhiều và có ô gõ thêm; bong bóng trả lời chỉ ghi đáp án. Trả lời một phần thì tìm ngay, quán điểm cao trước, kèm lời mời bổ sung và các câu còn lại; trả lời thêm thì lọc lại, "Vậy được rồi" là dừng. Lịch sử chỉ có khi đã đăng nhập: mở lại, hỏi tiếp, tìm lại trên bản đồ, xoá |
| Báo sai, báo cáo, chặn | "Thông tin sai? Báo cho mình" ở cuối trang quán, không cần đăng nhập. Báo cáo đánh giá (nút cờ) và người, chặn (cuối trang cá nhân) thì cần. Nói rõ gửi xong thì chuyện gì xảy ra; chặn phải hỏi lại. Không tự ẩn theo số lượt: người quản trị quyết ở `/admin` |
| Khách chưa đăng nhập | Kể tuổi, giới tính, sở thích ở nút cá nhân, mục "Sở thích" (không bắt buộc, xoá được); chỉ lưu trong trình duyệt và gửi kèm câu hỏi |
| Cá nhân hoá | Mục "Sở thích" có công tắc "Gợi ý theo gu của mình" (tắt thì không xếp theo gu, trợ lý không nhận điều đã khai), phần "Mình đoán gu của bạn" nói đoán từ mấy quán, và "Xoá lịch sử đã ghi nhớ" giữ lại quán đã đánh dấu. Chạm xem một lần không tính là sở thích |
| Cá nhân | Nút tròn ở góc trên bên phải (điện thoại: cạnh thanh tìm kiếm), bấm thì xổ bảng chọn. Đăng nhập (email hoặc Google), tạo tài khoản; hộp hồ sơ chia Hồ sơ, Sở thích, Đánh giá, Bảo mật. Trước khi tạo phải nói rõ lưu gì và gửi gì cho AI |
| App trên điện thoại | Nút quay lại của máy đóng từng lớp (hộp thoại, chat, chỉ đường, quán, danh sách) rồi mới rời app. Cài được lên màn hình chính: Android dùng hộp cài của trình duyệt, iPhone chỉ từng bước; mục "Cài vào điện thoại" ở nút cá nhân, không tự bật lời mời. Mất mạng thì nói thẳng, không giữ dữ liệu quán cũ để giả như còn mạng. Đang đi theo tuyến thì giữ màn hình sáng |
| Phiếu của bạn | Gom mọi điều đang lọc (vùng, loại, mong muốn) thành một tờ phiếu, gỡ được từng dòng. Luôn thấy được khi có điều đang lọc. Điện thoại chưa mở hết sheet thì phiếu là một hàng cuộn ngang, để còn thấy quán |
| Form tick tiêu chí | Chỉ mở khi người dùng muốn tự chọn (hoặc khi chat chưa bật). Danh sách tag lấy từ `GET /tags` |

### Loại địa điểm, mức nổi bật, vùng đông

- Màu theo loại: quán ăn đỏ, cafe vàng, trạm xăng xanh dương, hiệu thuốc xanh lá, tiện lợi xanh
  mòng két. Là chấm nhỏ trên ghim và dòng chữ loại; luôn kèm biểu tượng hoặc chữ. Thanh biểu tượng
  đáy vừa là bộ lọc vừa là chú thích.
- Cỡ trên bản đồ theo mẫu người dùng đưa ngày 04/12/2026: huy hiệu 32 px, biểu tượng 22 px, tên 11 px, dòng nghiêng 10,5 px; thanh biểu tượng cao 76 px, biểu tượng 40 px có bóng mềm, nhãn 12 px; viên lọc 40 px, chữ 13 px, phồng nhẹ và loang bóng quanh hộp (utility `puff`); nút tròn 40 px. Màn đầu trên điện thoại, thanh biểu tượng không hộp và không lớp nền (nhãn có quầng chữ `dock-label` để đọc được); hàng loại nơi (điện thoại và máy tính giống nhau) xếp theo một vòm cung mềm: mục giữa nhô cao, to và rõ nhất, hai bên thấp, nhỏ, mờ dần; lướt thì trượt chậm theo vòm, hai bên chừa trống nên loại nào cũng ra giữa được; loại đang chọn tự ra giữa, chưa chọn thì cafe ở giữa; thứ tự: xăng, thuốc, photobooth, cafe, quán ăn, tiện lợi, để nơi hay đi nhất nằm ở lõi (tắt chuyển động khi `prefers-reduced-motion`). Vùng chạm vẫn đủ 44 px (utility `tap`).
- Ghim là huy hiệu tròn trắng có biểu tượng 3D (chọn theo tên quán, chỉ để trang trí), tên đậm và
  một dòng nghiêng bên cạnh: người mình theo dõi, vinh danh, số sao và số lượt, điều khớp (đoán thì
  ghi đoán), số nguồn nhắc, hoặc "chưa có sao". Chật thì còn huy hiệu, rồi chấm màu. Huy hiệu mang
  số "+N" là còn N quán gộp ngay đó; chạm để phóng to.
- Đang xem gợi ý thì gợi ý là huy hiệu mang số thứ hạng; các quán khác quanh đó chỉ là chấm màu,
  không liệt kê dưới danh sách.
- Khi xem tự do, quán điểm cao và nhiều lượt đánh giá được ghi chữ trước. Điểm ít lượt bị kéo về trung
  bình. Chưa có đánh giá thì không vẽ sao.
- Vùng đông: ghim che nhau thì quán thấp hơn gộp vào ghim cao hơn. Không để nhãn đè lên nhau, không
  để chữ chui xuống dưới khung bên.

### Phong cách: bản đồ là trang chính (tham khảo Corner), chấm sao kiểu Letterboxd

Bản đồ nhạt, khối nổi bo tròn đổ bóng mềm, mực gần đen làm nút chính, hồng làm điểm nhấn, biểu tượng
3D. Học bố cục, không chép tên, hình hay chữ của app khác. Tiêu đề trang và "Phiếu của bạn" (mép răng
cưa, dấu tick) vẫn giữ.

Không giống template. **Không gradient tím**, không gradient trang trí, không kính mờ, không emoji ký
tự thay icon, không nhãn viết hoa giãn chữ phía trên tiêu đề. Biểu tượng 3D là ảnh trong
`web/public/icons3d` (Microsoft Fluent Emoji, giấy phép MIT, kèm LICENSE), dùng cho loại nơi và món;
nút thao tác dùng lucide.

Token khai báo trong `web/app/globals.css`, component chỉ dùng token:

| Token | Sáng | Tối | Dùng cho |
| --- | --- | --- | --- |
| `primary` (mực) | `#17171A` | `#F4F3F0` | Nút chính, thanh tìm kiếm; chữ đảo màu |
| `pink` | `#FF6FA8` | `#FF6FA8` | Đang chọn, ảnh đại diện, nhãn đếm; chữ mực |
| `link` | `#B3155B` | `#FF8FBA` | Chữ bấm được, tuyến đường |
| `sign` (vàng) | `#FFC72C` | `#FFC72C` | Cafe, sao, dải báo; chữ mực |
| `food` (đỏ chữ quán) | `#C62828` | `#D93A3A` | Quán ăn; chữ trắng |
| `fuel` | `#1565C0` | `#1F6FC4` | Trạm xăng |
| `pharmacy` (lá sấu) | `#1E7A4C` | `#1E7C4E` | Hiệu thuốc, đang mở |
| `store` | `#0E7480` | `#0F7A85` | Cửa hàng tiện lợi |
| `booth` | `#AD1457` | `#C2185B` | Photobooth; chữ trắng |
| `background` | `#F5F3EE` | `#101013` | Nền |
| `card` | `#FFFFFF` | `#1B1B20` | Sheet, khung, drawer |
| `foreground` | `#17171A` | `#F4F3F0` | Chữ chính |

Giao diện sáng, tối: theo hệ thống, người dùng đổi được và được nhớ. Màu không phải tín hiệu duy
nhất. Chữ đạt WCAG AA ở cả hai chế độ.

Bo góc mềm: khối nổi (`enamel`) 16 px, nút và ô nhập 12 đến 17 px, sheet và khung khoảng 26 px, nút bản
đồ, viên lọc và thanh tìm kiếm tròn hẳn, phiếu 2 px.
`hospital` (`#6A3FB5` sáng, `#7C55C8` tối) cho bệnh viện, chữ trắng.

Motion: mọi nút đổi trạng thái 200 ms, bấm thì lún nhẹ (không áp lên ghim bản đồ). Trong khung chat, ô đang chọn trượt, tin mới nhích lên, ba chấm khi trợ lý đang trả lời. Thả ghim thì ghim cắm xuống và rung một nhịp (220 ms). Sheet, khung trượt 180 ms, không
nảy. Không hiệu ứng xuất hiện hàng loạt.

### Chữ

- Một họ chữ **Be Vietnam Pro**: tiêu đề, tên quán dùng `font-heading` (600, 700, khít nhẹ),
  nội dung dùng `font-sans`.
- Nạp bằng `next/font/google` với `subsets: ["latin", "vietnamese"]`.
- Thang chữ cố định (khai báo trong `globals.css`): phụ 15 px, nội dung và ô nhập 16 px, tên quán 18 px,
  tiêu đề 20 và 24 px. Không chữ nội dung nào dưới 14 px, trừ lớp điều khiển trên bản đồ (nhãn ghim, thanh biểu tượng, viên lọc, thanh trên cùng, viên "Bạn cần gì?").
- Thanh biểu tượng đáy cuộn ngang (`ScrollRow`), không hiện thanh cuộn; máy tính có nút lùi, tiến
  nhỏ, chỉ hiện khi rê chuột vào hàng hoặc dùng bàn phím (máy cảm ứng thì luôn hiện).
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
