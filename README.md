# Ngõ Ngon (appfood)

Trợ lý gợi ý địa điểm ăn uống, cafe tại Hà Nội. Thiết kế đầy đủ: [design.md](design.md). Việc đang
làm và thứ tự các bước: [docs/ke-hoach.md](docs/ke-hoach.md).

Đã có **giai đoạn 1** (nền móng và dữ liệu): bản đồ, ghim vị trí và bán kính, lọc theo loại
và "đang mở", tìm theo tên không dấu, lịch sử khu vực, nhập dữ liệu từ OpenStreetMap,
trang nhập liệu tay tại `/admin`.

Đang làm **giai đoạn 2** (agent chat): bảng tick tiêu chí, tìm và xếp hạng, trợ lý chat.
Đã có tài khoản (email hoặc Google), hồ sơ sở thích và lịch sử chat. Chưa có: xác nhận email, quên
mật khẩu, nhập Google Takeout.

## Cấu trúc

| Thư mục | Nội dung |
| --- | --- |
| `api/` | FastAPI, SQLAlchemy 2 (async), Alembic, job nhập OSM |
| `web/` | Next.js (App Router), Tailwind, TanStack Query, MapLibre |
| `db/` | Postgres 16 + PostGIS + pgvector |

## Chạy trên máy

Cần Docker, Python 3.12, Node 22.18 trở lên. Lệnh viết cho PowerShell; trên macOS/Linux thay
`.venv\Scripts\` bằng `.venv/bin/`.

```powershell
docker compose up -d --build --wait

cd api
python -m venv .venv
.venv\Scripts\pip install -r requirements-dev.txt
.venv\Scripts\alembic upgrade head
.venv\Scripts\python -m app.jobs.import_osm      # nội thành, khoảng 4.400 địa điểm, cần mạng
.venv\Scripts\uvicorn app.main:app --reload --no-access-log
```

```powershell
cd web
npm install
npm run dev                                      # http://localhost:3000
```

Cấu hình tuỳ chọn: chép `.env.example` thành `.env` (API) và `web/.env.example` thành
`web/.env.local`. Có `GOONG_API_KEY` thì thanh trên hiện địa chỉ của ghim và tìm được địa chỉ;
không có thì hiện toạ độ và chỉ tìm theo tên quán.

Cổng Postgres là **55432** và Redis là **56379** để không đụng bản cài sẵn trên máy.

Nếu `docker compose up --build` báo `additional privileges requested`, build riêng rồi chạy:

```powershell
docker build -t appfood-db db
docker compose up -d --wait
```

## Thêm địa điểm từ Overture Maps

OpenStreetMap ở Hà Nội còn thưa. [Overture Maps](https://docs.overturemaps.org/guides/places) thêm khoảng
20.000 địa điểm nội thành (CDLA-Permissive-2.0 hoặc Apache-2.0 tuỳ nguồn từng bản ghi):

```powershell
pip install overturemaps                          # nên cài trong venv riêng
overturemaps download --bbox=105.74,20.96,105.92,21.10 -f geojson --type=place -o places.geojson
cd api
.venv\Scripts\python -m app.jobs.import_overture ..\places.geojson --dry-run   # xem sẽ nhập gì
.venv\Scripts\python -m app.jobs.import_overture ..\places.geojson
.venv\Scripts\python -m app.jobs.auto_verify   # soi đủ 7 loại, ghi cả bộ dữ liệu gốc và ngày của nguồn
.venv\Scripts\python -m app.jobs.import_chains           # đối chiếu hiệu thuốc, Circle K, GS25; thêm --apply mới ghi
.venv\Scripts\python -m app.jobs.google_check plan     # rà quán ăn, cafe với Google Maps (xem dưới)
```

Rà với Google Maps dùng Places API (New) và key của bạn (`GOOGLE_MAPS_API_KEY`): `plan` ước lượng số
lượt gọi, `fetch --max-calls 20` gọi không quá số đó (chạy lại thì đi tiếp), `report` đối chiếu và ghi
`reports/doi-chieu-google.md`, không sửa database. Dữ liệu Google chỉ giữ 30 ngày ở `data-cache/google/`
và phải gỡ trước khi công khai app (điều khoản không cho bày trên bản đồ không phải của Google).

Sau khi nhập quán, ghi phường cho địa chỉ theo ranh giới OpenStreetMap (chạy lại mỗi khi thêm quán):

```powershell
.venv\Scripts\python -m app.jobs.import_wards          # cần mạng; --file <json> để dùng bản đã tải
```

Sao lưu database trước (mục "Nhập liệu tay"). Dữ liệu này phần lớn từ trang Facebook của quán: **không
có giờ mở cửa**, chưa kiểm chứng, còn lẫn nơi đã đóng hoặc đặt sai loại dù đã lọc theo độ tin cậy và
tên. Bệnh viện chỉ lấy từ OpenStreetMap.

Không nhập dữ liệu Google Maps: [điều khoản Places API](https://developers.google.cn/maps/documentation/places/web-service/policies)
không cho lưu lại nội dung (trừ `place_id`) và buộc hiển thị trên bản đồ Google.

## Việc cần gấp và đường tới quán nhiều cơ sở

Trong chat, "hết xăng", "đang ốm", "cần tạp hóa", "chỉ đường tới ..." được nhận ra ngay trên máy
([web/lib/intent.ts](web/lib/intent.ts)), không tốn lượt AI; câu nói khác đi thì trợ lý chuyển sang
cùng các thẻ đó. Trạm xăng, hiệu thuốc, tiện lợi tìm trong 2 km, bệnh viện 5 km; không có nơi chắc
chắn đang mở thì nói rõ và hỏi có mở rộng không. App không chẩn đoán bệnh, trường hợp nặng luôn kèm
nút gọi 115.

## Lượt được nhắc từ TikTok và Facebook

Nhu cầu khó kiểm chứng như "cafe ngồi học" được trả lời bằng lời gợi ý có nguồn, không phải bằng
khẳng định của app. App không cào mạng xã hội:

1. Người dùng gửi link ở cuối danh sách quán, hoặc người quản trị dán link ở `/admin`, tab
   "Link".
2. Người duyệt mở bài, chép caption vào. TikTok oEmbed hiện thường không trả caption.
3. Bấm "Để trợ lý tìm tên quán": Claude đề xuất quán và tiêu chí, hoặc tìm quán bằng tay.
4. Duyệt thì quán hiện "Được gợi ý: Ngồi học (N nguồn)" kèm link bài đăng.

Nguồn được đếm theo người đăng. "Đang được nhắc" là bài đăng trong 30 ngày (ngày đăng của video
TikTok suy từ mã video; link khác tính theo ngày gửi). Lượt gợi ý được tính khi xếp hạng, nhẹ hơn
tag nhập tay. Mỗi người gửi tối đa 10 link một ngày, không link nào hiện ra khi chưa duyệt.

## Trợ lý chat

Bảng tick tiêu chí và tìm kiếm chạy được ngay, không cần key. Để bật trò chuyện, thêm vào `.env`
rồi chạy lại API:

```
ANTHROPIC_API_KEY=...
IP_HASH_SECRET=chuỗi-ngẫu-nhiên
```

Hoặc dùng key OpenRouter (tin nhắn khi đó đi qua OpenRouter):

```
OPENROUTER_API_KEY=...
CHAT_MODEL=anthropic/claude-haiku-5.5
IP_HASH_SECRET=chuỗi-ngẫu-nhiên
```

Màn chính `/` theo [CLAUDE.md](CLAUDE.md): trợ lý hỏi từng câu bằng nút, ghi điều đang lọc vào
"Phiếu của bạn". Nói tên chỗ ("cafe ở hồ Gươm, bán kính 1km") thì bản đồ tự chuyển tới đó; tên chỗ
tra trong [api/app/services/landmarks.py](api/app/services/landmarks.py), rồi tên đường trong dữ
liệu, rồi Goong nếu có key. Bảng tick đầy đủ và ô gửi link còn ở `/ban-cu`. Mỗi quán có trang
riêng `/places/<mã>`. Thiết kế ở mục 18.

Mặc định dùng `claude-haiku-5-5` (đổi bằng `CHAT_MODEL`, `CHAT_EFFORT`). Giới hạn 30 tin nhắn mỗi
người và 1000 tin toàn hệ thống mỗi ngày (đổi bằng `CHAT_DAILY_LIMIT`, `CHAT_DAILY_LIMIT_TOTAL`),
đếm bằng Redis; Redis tắt thì chat từ chối phục vụ.
Token và chi phí ước tính của từng cuộc nằm ở bảng `conversations`. Đổi model thì sửa bảng giá
trong [api/app/agent/loop.py](api/app/agent/loop.py).

Cách agent bị ràng buộc:

- Thẻ quán luôn dựng từ database. Trong câu chữ, model trỏ tới quán bằng mã `[[P1]]` và server
  thay bằng tên thật; mã lạ bị xoá. Chữ model tự gõ thì chưa được kiểm tra tự động.
- Toạ độ ghim không gửi cho model. Agent không có tool ghi dữ liệu.
- Mỗi câu hỏi tối đa 6 lượt tool.

Chỉ quán có bằng chứng khớp ít nhất một điều cần tìm mới được gợi ý. Xếp hạng theo mục 14 và 25: độ
khớp, điểm đánh giá theo từng tiêu chí, độ tin cậy dữ liệu, khoảng cách và lượt được nhắc (thêm điểm theo gu khi đã đồng ý ghi nhớ, mục 19). Giao diện hiện từng phần điểm và nói vì
sao quán này đứng trên quán kia. Quán chưa được gắn tag có thể được đoán tag từ tên hoặc dữ liệu OSM, và giao diện ghi rõ
là đoán.

## Tài khoản và hồ sơ

Email và mật khẩu hoặc Google, từ 16 tuổi (design.md mục 23, 24). Cần migration mới nhất
(`alembic upgrade head`, tới 0017). Tuổi, giới tính, sở thích và nhu cầu tự khai được gửi cho dịch vụ AI để gợi ý sát hơn; khách chưa đăng nhập thì
chỉ lưu trong trình duyệt. Giới hạn: 5 tài khoản mới mỗi mạng một ngày (`SIGNUP_DAILY_LIMIT`), 30
lượt đăng nhập mỗi mạng và mỗi email một ngày (`LOGIN_DAILY_LIMIT`). Chưa gửi được email, nên quên mật
khẩu thì chưa lấy lại được.

Bật đăng nhập Google: tạo OAuth client loại "Web application" trong Google Cloud Console, thêm
`http://localhost:3000` (và tên miền thật) vào "Authorized JavaScript origins", rồi ghi
`GOOGLE_CLIENT_ID=...` vào `.env` và chạy lại API. Chưa đặt thì nút Google không hiện. Email đã có tài
khoản mật khẩu mà đăng nhập bằng Google thì chuyển hẳn sang Google, mật khẩu cũ và các phiên cũ bị xoá
(app chưa xác nhận email nên không tin mật khẩu đặt trước).

## Đánh giá kèm ảnh

Cần đăng nhập. Trên thẻ quán bấm "Viết đánh giá, gửi ảnh": chấm sao, tối đa 4 ảnh, đặc điểm của
quán. **Mọi đánh giá chờ duyệt** ở `/admin`, tab "Đánh giá". Từ chối thì xoá hẳn ảnh.

- Ảnh được thu nhỏ trên máy người gửi, máy chủ ghi lại thành JPEG nên không giữ EXIF và toạ độ
  chụp. Ảnh lưu ở `api/uploads/` (đổi bằng `UPLOAD_DIR`); sao lưu cùng database.
- Chọn "Mình đang ở quán" và đứng trong 150 m thì có nhãn "Gửi tại quán"; toạ độ không được lưu.
- Mỗi tài khoản một đánh giá cho một quán, tối đa 5 đánh giá một ngày (`REVIEW_DAILY_LIMIT`).
- Đặc điểm trong đánh giá đã duyệt được tính khi xếp hạng. Lúc duyệt, chữ của đánh giá được gửi cho
  model để chấm từng khía cạnh (design.md mục 25); chưa có key chat thì bỏ qua bước này.

## Ghim trước khi gợi ý, và gu của bạn

Nói tên chỗ trong chat thì trợ lý đưa bản đồ tới đó để người dùng ghim điểm, chọn bán kính và nói
muốn tìm gì, rồi mới hỏi thêm.

"Gu" gồm các danh sách, mục "Đã thích" (kèm ghi chú, giờ bấm) và sở thích tự kể. Khi tìm quán, gợi ý lai (design.md mục 19): lọc theo đặc điểm quán đã thích, và lọc cộng tác khi có ít
nhất 3 người từ 2 mạng khác nhau cùng thích. Chạy thử trên một máy sẽ không thấy phần cộng tác; phần
theo đặc điểm cần quán đã thích có tag (gắn ở `/admin`). Đặt `IP_HASH_SECRET` trong `.env`, nếu không
gu mất mỗi lần khởi động lại máy chủ. Giới hạn ghi nhớ: `EVENT_DAILY_LIMIT` (mặc định 600 mỗi người).

## Bảng xếp hạng và photobooth

`GET /top?group=cafe|quan_an|nha_hang|photobooth&period=week|month|all` xếp theo lượt xem, hỏi đường, lưu
và đánh giá tốt (quán đủ 5 điểm mới lên bảng); thêm `lat`, `lng`, `radius_m` để chỉ lấy một vùng. `GET /top/best` trả các quán được
vinh danh (chấm phát sáng trên bản đồ). Cả hai trống cho tới khi có người dùng và đánh giá
(design.md mục 20, 21). Photobooth trên OpenStreetMap rất ít; thêm quán ở `/admin`.

## Thu thập bằng chứng từ web

Tìm bài viết theo một nhu cầu, khớp tên quán với database rồi đưa vào hàng chờ duyệt ở `/admin`, tab
"Link":

```
cd api
.venv\Scripts\python -m app.jobs.gather_evidence "quán cafe yên tĩnh ngồi làm việc" --category cafe --area "Cầu Giấy"
```

Thêm `--dry-run` để chỉ xem. Cần `OPENROUTER_API_KEY`; mỗi lần chạy tốn vài cent. Kết quả mỗi lần có
thể khác. Mở bài và đối chiếu địa chỉ, đặc điểm trước khi duyệt: bài gom hay ghép đặc điểm trái nhau
và chuỗi nhiều cơ sở có thể bị gán nhầm cơ sở. Không lấy dữ liệu Google Maps.

## Chấm trợ lý

Trợ lý được cải tiến bằng prompt và tool, đo bằng bộ tình huống chạy qua máy chủ đang bật:

```
cd api
.venv\Scripts\python evals/agent_eval.py            # tất cả
.venv\Scripts\python evals/agent_eval.py --only hot_tuan,ngoai_le
```

Mỗi tin nhắn gọi LLM thật, tốn tiền và tính vào hạn mức chat trong ngày. Chạy lại sau khi sửa
`app/agent/prompt.py` hoặc đổi model; gặp lỗi mới ngoài thực tế thì thêm một tình huống.

## Chỉ đường trong app

"Chỉ đường" lấy vị trí thật (khi người dùng cho phép), vẽ tuyến trên bản đồ kèm từng chặng tiếng
Việt cho xe máy, đi bộ hoặc ô tô, tự tính lại khi đi lệch. Không cho phép vị trí thì đi từ điểm
ghim hoặc giữa khu đang xem.

Tuyến do máy chủ Valhalla công cộng của FOSSGIS tính (`ROUTING_URL`), gọi qua `POST /route`. Điểm
đi và đến được gửi tới máy chủ đó; app không ghi toạ độ vào log. Bản công cộng chỉ dành cho dùng
nhẹ: mở rộng thì tự chạy Valhalla. Thời gian chưa tính tắc đường, chưa có chỉ đường bằng giọng nói.

Trình duyệt chỉ cho lấy vị trí trên `localhost` hoặc HTTPS, nên mở trên điện thoại qua địa chỉ IP
trong mạng nhà sẽ không định vị được.

## Đưa lên máy chủ

Từng bước, sao lưu, khôi phục và việc cần kiểm trước khi gửi link: [docs/trien-khai.md](docs/trien-khai.md).

```bash
cp deploy/env.example deploy/.env    # rồi điền
docker compose -f deploy/compose.yml up -d --build --wait
```

Tự dựng cách khác thì image API chạy với `APP_ENV=production`, cần `IP_HASH_SECRET` và
`DEVICE_HASH_SECRET` (mỗi khoá từ 16 ký tự; đang có dữ liệu cũ thì đặt `DEVICE_HASH_SECRET` bằng
`IP_HASH_SECRET` cũ), `TRUSTED_PROXIES` là địa chỉ proxy đứng trước, và volume cho `/app/uploads`.

## Báo sai, báo cáo và chặn

- Trên trang quán, "Thông tin sai? Báo cho mình" không cần đăng nhập. Báo cáo đánh giá (nút cờ), báo
  cáo hay chặn người dùng (cuối trang cá nhân) thì cần.
- Xử lý ở `/admin`, tab "Báo cáo": gộp theo đối tượng, nhiều mạng báo đứng trước; gỡ đánh giá, đánh
  dấu quán đóng, chuyển hồ sơ về kín, hoặc bỏ qua. Không có gì tự ẩn theo số lượt.
- Người báo không còn thấy đánh giá đó trên trang quán. Chặn thì hai bên không thấy trang và hoạt động
  của nhau, bỏ theo dõi cả hai chiều. Giới hạn 20 lượt mỗi mạng mỗi ngày (`REPORT_DAILY_LIMIT`).
- Mọi thao tác quản trị được ghi vào "Nhật ký thao tác".

## Danh sách và link chia sẻ

- Nút "Danh sách" ở trang quán thêm quán vào danh sách tự đặt tên (cần tài khoản; 20 danh sách, mỗi
  danh sách 200 quán). Không có danh sách mặc định.
- Mặc định riêng tư. Trong "Gu", mở một danh sách rồi "Tạo link chia sẻ": link `/?ds=<mã>` mở
  thẳng danh sách trên bản đồ, không cần đăng nhập, kể cả khi hồ sơ kín. "Tắt link" thì mã cũ chết.
- Người nhận báo cáo được danh sách; báo cáo tính cho người chia sẻ, xử lý ở `/admin` ("Chuyển hồ sơ
  về kín" tắt luôn các link).

## Sở thích và cá nhân hoá

- Người mới được mời 3 câu (đi để làm gì, mức chi, không gian), bỏ qua được. Câu trả lời vào mục "Sở
  thích": khách lưu trên máy, tài khoản lưu trên máy chủ.
- Công tắc "Gợi ý theo gu của mình": tắt thì tìm kiếm không xếp theo gu và trợ lý không nhận điều đã
  khai. "Xoá lịch sử đã ghi nhớ" (`POST /me/forget` với `history_only`) giữ quán đã đánh dấu và ghi chú.
- Chỉ mở xem một quán thì không tính vào gu.

## So sánh quán

Trong danh sách (gợi ý, "Gu", danh sách đã lưu) bấm "So sánh quán", chạm 2 đến 3 quán rồi
"So sánh": loại, khoảng cách, giờ mở cửa, điểm đánh giá, mức đã trả, nguồn nhắc, khen chê theo tiêu
chí. Ô nào chưa có số liệu thì ghi là chưa có; không chấm quán nào hơn.

## Log lượt tìm và số đo pilot

- Mỗi lượt tìm (ô tìm, bảng tick, trợ lý) ghi câu tìm hoặc tiêu chí, vùng làm tròn khoảng 100 m, số kết
  quả, thời gian trả lời, 20 quán đầu kèm lý do và phiên bản xếp hạng. Chỉ người đăng nhập hoặc đã cho
  ghi nhớ gu mới gắn mã máy đã băm. Giữ 180 ngày.
- Gõ tiếp trong ô tìm thì lượt gõ dở được thay, không đếm thành nhiều lượt. Mở xem, chỉ đường, lưu,
  "Đã đi", chia sẻ, "Không hợp" được gắn vào lượt tìm đã bày quán đó.
- Xem ở `/admin`, tab "Số đo" (7, 28 hoặc 180 ngày), định nghĩa nằm trong
  [api/app/services/metrics.py](api/app/services/metrics.py). Tài khoản đội khảo sát không được tính,
  nhưng khách chưa đăng nhập của đội thì không nhận ra được. Đặt `PILOT_STARTS_ON=YYYY-MM-DD` thì số
  đo chỉ tính lượt tìm và đánh giá từ ngày đó. Số đo trên máy mình có lẫn lượt thử, chỉ số trên máy chủ
  thật mới dùng để kết luận.

## Nhập liệu tay (`/admin`)

1. Tạo token và ghi vào `.env` ở gốc repo: `ADMIN_TOKEN=...` (tối thiểu 16 ký tự), rồi chạy lại API.
   Tạo token: `python -c "import secrets;print(secrets.token_urlsafe(32))"`
2. Mở http://localhost:3000/admin và dán token.
3. Chọn khu vực, mở từng quán, sửa giờ mở cửa, tag, vị trí, trạng thái rồi lưu. Quán không cần
   sửa gì thì bấm "Xác nhận đã đúng".

**Nhập tại chỗ** (`/admin/tai-cho`, làm cho điện thoại): bấm "Quán quanh chỗ tôi đứng" (trong 200 m)
hoặc gõ tên, chọn cách mình biết (xem tại quán, hỏi nhân viên, biển hiệu menu, gọi điện), bấm giờ mở
cửa, mức giá, đặc điểm rồi lưu; quán chưa có thì thêm ngay chỗ đang đứng. Trang quán ghi ngày và cách
đã kiểm. Định vị chỉ chạy trên HTTPS hoặc `localhost`, nên dùng trên máy chủ thật.

**Kiểm dữ liệu** (tab "Số đo", nút "Kiểm dữ liệu"): nghi trùng quán, tên dính số điện thoại, giờ
không đọc được, loại không khớp tên, toạ độ ngoài Hà Nội, lần kiểm quá 180 ngày, và số quán còn
thiếu địa chỉ, giờ, đặc điểm. Chỉ chỉ chỗ, không tự sửa; chạy tay, chưa hẹn giờ.

Trường đã sửa tay không bị lần nhập OSM sau ghi đè. Danh sách tag nằm ở
[api/app/tags.py](api/app/tags.py) (mục 13 của thiết kế).

Dữ liệu nhập tay chỉ nằm trong database. Sao lưu trước khi xoá volume Docker:

```powershell
docker compose exec -T db pg_dump -U appfood -Fc -f /tmp/appfood.dump appfood
docker compose cp db:/tmp/appfood.dump .ppfood.dump
```

## Theo dõi gu và biểu tượng

- Hồ sơ mặc định kín. Người dùng tự bật "Công khai hồ sơ" ở mục Bạn bè thì người khác mới xem được
  tên, đánh giá đã duyệt và theo dõi được (design.md mục 26 và 38).
- **Thích, không thích**: hai nút ở đáy trang quán, chỉ người bấm thấy. Quán thích là "Gu";
  quán không thích không được gợi ý lại. **Hữu ích**: người đăng nhập bấm ở đánh giá để bài và ảnh đó
  đứng trước.
- **% hợp gu** (cần đăng nhập): tính từ số sao và tiêu chí đã tick ở những quán cả hai cùng có đánh giá
  đã duyệt; dưới 3 quán chung thì không đưa con số. Người hợp từ 50% đứng đầu danh sách hồ sơ công
  khai. Công thức ở [api/app/services/taste.py](api/app/services/taste.py).
- Chặn và báo cáo người dùng: xem mục "Báo sai, báo cáo và chặn".
- Biểu tượng 3D trong `web/public/icons3d` là Microsoft Fluent Emoji, giấy phép MIT (xem `LICENSE.txt`
  cùng thư mục).

## Kiểm tra

```powershell
cd api
$env:RUN_DB_TESTS = "1"                          # bỏ qua nếu không có Postgres
.venv\Scripts\python -m pytest
.venv\Scripts\ruff check .

cd ..\web
npm test
npm run typecheck
npm run build
```

Chất lượng ô tìm kiếm đo bằng bộ 50 truy vấn, cách chạy và số đo hiện tại ở
[docs/danh-gia-tim-kiem.md](docs/danh-gia-tim-kiem.md).

## API

| Endpoint | Việc nó làm |
| --- | --- |
| `GET /places/search` (hoặc `/places/nearby`) | `lat`, `lng`, `radius_m` (200 đến 10000), `category`, `open_now`, `tags`, `q` |
| `GET /places/{id}` | Chi tiết một địa điểm |
| `GET /health`, `/health/ready` | Tiến trình còn sống; hỏi được database và Redis |
| `POST /search` | Ô tìm: `{area, q, category, open_now}`. Đọc vị trí ("gần Duy Tân", "trên đường Xuân Thủy"), tiêu chí, giá, giờ; tên gõ sai thì đưa tên gần giống và nói rõ |
| `POST /search/criteria` | Tìm và xếp hạng theo bảng tick |
| `POST /search/{id}/events` | Người tìm chạm vào một kết quả (`open`, `directions`, `save`, `been`, `share`, `dismiss`) |
| `GET /admin/metrics?days=28` | Số đo pilot so với ngưỡng |
| `POST /chat` (SSE), `GET /chat/status`, `DELETE /chat/{id}` | Trợ lý chat |
| `GET /places/by-name` | `q` (từ 2 chữ): quán ăn, cafe, photobooth theo tên ở cả thành phố, tối đa 20; dùng cho trang `/cham` |
| `GET /places/branches` | Mọi cơ sở có tên khớp (`q`, `lat`, `lng`), gần trước |
| `/account/register`, `/google`, `/login`, `/logout`, `/me`, `/password`, `/delete`, `/reviews`, `/conversations` | Tài khoản, hồ sơ, lịch sử |
| `GET /tags` | Danh sách tiêu chí theo loại quán |
| `GET /review-criteria?category=restaurant\|cafe` | Bộ tiêu chí đánh giá đang dùng ([docs/taxonomy-v1.md](docs/taxonomy-v1.md)) |
| `GET`, `POST /places/{id}/reviews`, `GET /photos/{tên}` | Đánh giá kèm ảnh. Gửi lại là sửa bản cũ và chờ duyệt lại; `criteria` dạng `mã:good` hoặc `mã:bad`, `drop` là ảnh cũ muốn bỏ |
| `POST /suggestions/same`, `POST /suggestions`, `GET /suggestions/mine`, `PUT /suggestions/{id}` | Thêm quán mà bản đồ chưa có (cần đăng nhập): tìm quán cùng tên trong 50 m để người dùng đối chiếu; gửi quán mới (tên, loại, toạ độ, sao, lời, giờ, ảnh) và chờ duyệt, tối đa 5 quán mỗi ngày; `contact` là cách liên lạc người gửi để lại (chỉ admin thấy); `PUT` sửa quán còn chờ duyệt (`keep` là ảnh cũ giữ lại) |
| `GET /places/{id}/reviews/mine`, `GET /places/{id}/profile` | Đánh giá của chính mình để sửa; khen chê theo tiêu chí và mức đã trả của quán |
| `POST /me/events`, `/me/note`, `/me/profile`, `/me/suggest`, `/me/forget` | Gu ẩn danh: ghi nhớ, xem, gợi ý, xoá |
| `GET /top`, `GET /top/best`, `POST /places/{id}/hit` | Bảng xếp hạng, quán được vinh danh; đếm lượt xem, hỏi đường ẩn danh |
| `POST /route` | Chỉ đường (`start`, `end`, `mode`: `motorbike`, `walk`, `car`) |
| `/admin/places`, `/admin/progress`, `/admin/reviews` | Nhập liệu tay và duyệt đánh giá, cần `Authorization: Bearer <ADMIN_TOKEN>` |
| `GET /report-reasons`, `POST /places/{id}/reports`, `POST /reviews/{id}/report`, `POST /people/{id}/report` | Báo sai thông tin quán (khách được), báo cáo đánh giá và người dùng (cần đăng nhập) |
| `GET /blocks`, `PUT`, `DELETE /people/{id}/block` | Chặn và bỏ chặn |
| `GET`, `POST /me/lists`, `GET`, `PUT`, `DELETE /me/lists/{id}` | Danh sách của mình (`?place_id=` cho biết quán đã nằm trong đâu); `PUT` đổi tên, bật tắt link (`shared`) |
| `POST /me/lists/{id}/items`, `DELETE /me/lists/{id}/items/{place_id}` | Thêm, bỏ quán trong danh sách tự đặt |
| `GET /lists/{mã}`, `POST /lists/{mã}/report` | Xem danh sách được chia sẻ (không cần đăng nhập); báo cáo thì cần |
| `POST /compare` | 2 đến 3 quán (`place_ids`) cạnh nhau, đúng thứ tự chọn, kèm khen chê theo tiêu chí và mức đã trả |
| `GET /admin/data-check?area=cau-giay` | Chỗ trong dữ liệu quán cần xem lại (`area` trống là mọi khu) |
| `POST /admin/places/near` | Quán ăn và cafe trong 200 m quanh người đang nhập liệu |
| `GET`, `PUT /admin/reports`, `GET /admin/actions` | Hàng chờ báo cáo và nhật ký thao tác quản trị |
| `GET /admin/suggestions`, `PUT /admin/suggestions/{id}` | Duyệt quán người dùng thêm: duyệt thành quán mới, hoặc `same_as` để đưa đánh giá vào quán đã có; từ chối thì xoá ảnh |
| `PUT /admin/reviews/team` | Đánh dấu tài khoản đội khảo sát (`email`, `team`); đánh giá của họ có nhãn riêng |

Nhờ người đã đến đánh giá: nút trong mục đánh giá của quán chép link `/?quan=<id>&viet=1`. Mở link,
đăng nhập là vào thẳng form.
| `GET /geocode/spot?q=` | Điểm đi người dùng gõ ra toạ độ; không có Goong thì chỉ tới tên chỗ quen hoặc giữa đường |
| `GET /geocode/reverse`, `/geocode/search`, `/geocode/location` | Qua Goong, trống nếu chưa có key. Nhớ câu trả lời một ngày; 200 câu hỏi mới mỗi mạng mỗi ngày (`GEOCODE_DAILY_LIMIT`) |

Tài liệu tương tác: http://localhost:8000/docs

## Giới hạn hiện tại

- Chỉ khoảng 800 trong gần 25.000 địa điểm có giờ mở cửa; Overture không có giờ. Bộ lọc "Đang mở" chỉ trả nơi chắc chắn
  đang mở và cho biết bao nhiêu nơi bị ẩn. Cần nhập tay giờ cho các quán nổi bật (mục 11).
- Vùng nhập và các "khu" là khung gần đúng, vì cấp quận đã bỏ từ 01/07/2025.
- Giờ ngày lễ (`PH`) và cú pháp `opening_hours` phức tạp chưa hỗ trợ; được coi là "chưa rõ".
- Lịch sử khu vực chỉ lưu trong trình duyệt, kể cả khi đã đăng nhập.
- Chưa xác nhận email, chưa có quên mật khẩu, chưa nhận người dưới 16 tuổi.
- Tag mục đích đi (nhậu, hẹn hò, gia đình) gần như trống, nên xếp theo mục đích chưa thấy tác dụng.
- Mới giới hạn tần suất cho chat, link, đánh giá, chỉ đường, tìm địa chỉ, đăng ký và đăng nhập;
  chưa giới hạn các API đọc địa điểm (cần trước khi mở công khai).
- Chat mới thử tay vài lượt qua OpenRouter; bộ 50 câu hỏi mẫu (mục 16) chưa có.
- Phần lớn quán chưa có tag, nên mong muốn như "rooftop" hay "sôi động" thường được ghi là chưa
  thấy trong dữ liệu.
- Cuộc trò chuyện chỉ được bảo vệ bằng mã ngẫu nhiên; dữ liệu quá 180 ngày bị xoá khi có lượt
  chat mới.
- `/admin` dùng một token chung: nhật ký ghi đã làm gì và lúc nào, không biết ai làm. Thay bằng tài khoản và phân quyền khi
  có đăng nhập.

## Nguồn dữ liệu

Dữ liệu địa điểm © những người đóng góp [OpenStreetMap](https://www.openstreetmap.org/copyright),
giấy phép ODbL, và [Overture Maps Foundation](https://docs.overturemaps.org/attribution). Bản đồ nền mặc định từ [OpenFreeMap](https://openfreemap.org).
