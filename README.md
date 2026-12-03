# appfood

Trợ lý gợi ý địa điểm ăn uống, cafe tại Hà Nội. Thiết kế đầy đủ: [design.md](design.md).

Đã có **giai đoạn 1** (nền móng và dữ liệu): bản đồ, ghim vị trí và bán kính, lọc theo loại
và "đang mở", tìm theo tên không dấu, lịch sử khu vực, nhập dữ liệu từ OpenStreetMap,
trang nhập liệu tay tại `/admin`.

Đang làm **giai đoạn 2** (agent chat): bảng tick tiêu chí, tìm và xếp hạng, trợ lý chat.
Chưa có: onboarding sở thích, lưu yêu thích và lịch sử theo tài khoản, nhập Google Takeout.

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
.venv\Scripts\python -m app.jobs.import_osm      # tải khoảng 2.000 địa điểm, cần mạng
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

## Lượt được nhắc từ TikTok và Facebook

Nhu cầu khó kiểm chứng như "cafe ngồi học" được trả lời bằng lời gợi ý có nguồn, không phải bằng
khẳng định của app. App không cào mạng xã hội:

1. Người dùng gửi link ở cuối danh sách quán, hoặc người quản trị dán link ở `/admin`, tab
   "Link mạng xã hội".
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

Xếp hạng theo mục 14: độ khớp, điểm đánh giá trong app, độ tin cậy dữ liệu, khoảng cách và lượt
được nhắc ("điểm cùng gu" chưa có vì chưa có tài khoản). Giao diện hiện từng phần điểm và nói vì
sao quán này đứng trên quán kia. Quán chưa được gắn tag có thể được đoán tag từ tên hoặc dữ liệu OSM, và giao diện ghi rõ
là đoán.

## Đánh giá kèm ảnh

Trên thẻ quán bấm "Viết đánh giá, gửi ảnh": chấm sao, tối đa 4 ảnh, đặc điểm của quán. Chưa có
đăng nhập (thiết kế mục 15 dùng tài khoản Google, cần OAuth client của chủ app), nên **mọi đánh giá
chờ duyệt** ở `/admin`, tab "Đánh giá". Từ chối thì xoá hẳn ảnh.

- Ảnh được thu nhỏ trên máy người gửi, máy chủ ghi lại thành JPEG nên không giữ EXIF và toạ độ
  chụp. Ảnh lưu ở `api/uploads/` (đổi bằng `UPLOAD_DIR`); sao lưu cùng database.
- Chọn "Mình đang ở quán" và đứng trong 150 m thì có nhãn "Gửi tại quán"; toạ độ không được lưu.
- Mỗi người một đánh giá cho một quán, tối đa 5 đánh giá một ngày (`REVIEW_DAILY_LIMIT`), nhận
  theo mã băm của IP.
- Đặc điểm trong đánh giá đã duyệt được tính khi xếp hạng. Nội dung đánh giá không gửi cho model.

## Ghim trước khi gợi ý, và gu của bạn

Nói tên chỗ trong chat thì trợ lý đưa bản đồ tới đó để người dùng ghim điểm, chọn bán kính và nói
muốn tìm gì, rồi mới hỏi thêm.

"Gu của bạn" gợi ý lai (design.md mục 19): lọc theo đặc điểm quán đã thích, và lọc cộng tác khi có ít
nhất 3 người từ 2 mạng khác nhau cùng thích. Chạy thử trên một máy sẽ không thấy phần cộng tác; phần
theo đặc điểm cần quán đã thích có tag (gắn ở `/admin`). Đặt `IP_HASH_SECRET` trong `.env`, nếu không
gu mất mỗi lần khởi động lại máy chủ. Giới hạn ghi nhớ: `EVENT_DAILY_LIMIT` (mặc định 600 mỗi người).

## Chỉ đường trong app

"Chỉ đường" lấy vị trí thật (khi người dùng cho phép), vẽ tuyến trên bản đồ kèm từng chặng tiếng
Việt cho xe máy, đi bộ hoặc ô tô, tự tính lại khi đi lệch. Không cho phép vị trí thì đi từ điểm
ghim hoặc giữa khu đang xem.

Tuyến do máy chủ Valhalla công cộng của FOSSGIS tính (`ROUTING_URL`), gọi qua `POST /route`. Điểm
đi và đến được gửi tới máy chủ đó; app không ghi toạ độ vào log. Bản công cộng chỉ dành cho dùng
nhẹ: mở rộng thì tự chạy Valhalla. Thời gian chưa tính tắc đường, chưa có chỉ đường bằng giọng nói.

Trình duyệt chỉ cho lấy vị trí trên `localhost` hoặc HTTPS, nên mở trên điện thoại qua địa chỉ IP
trong mạng nhà sẽ không định vị được.

## Nhập liệu tay (`/admin`)

1. Tạo token và ghi vào `.env` ở gốc repo: `ADMIN_TOKEN=...` (tối thiểu 16 ký tự), rồi chạy lại API.
   Tạo token: `python -c "import secrets;print(secrets.token_urlsafe(32))"`
2. Mở http://localhost:3000/admin và dán token.
3. Chọn khu vực, mở từng quán, sửa giờ mở cửa, tag, vị trí, trạng thái rồi lưu. Quán không cần
   sửa gì thì bấm "Xác nhận đã đúng".

Trường đã sửa tay không bị lần nhập OSM sau ghi đè. Danh sách tag nằm ở
[api/app/tags.py](api/app/tags.py) (mục 13 của thiết kế).

Dữ liệu nhập tay chỉ nằm trong database. Sao lưu trước khi xoá volume Docker:

```powershell
docker compose exec -T db pg_dump -U appfood -Fc -f /tmp/appfood.dump appfood
docker compose cp db:/tmp/appfood.dump .ppfood.dump
```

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

## API

| Endpoint | Việc nó làm |
| --- | --- |
| `GET /places/search` (hoặc `/places/nearby`) | `lat`, `lng`, `radius_m` (200 đến 10000), `category`, `open_now`, `tags`, `q` |
| `GET /places/{id}` | Chi tiết một địa điểm |
| `POST /search/criteria` | Tìm và xếp hạng theo bảng tick |
| `POST /chat` (SSE), `GET /chat/status`, `DELETE /chat/{id}` | Trợ lý chat |
| `GET /tags` | Danh sách tiêu chí theo loại quán |
| `GET`, `POST /places/{id}/reviews`, `GET /photos/{tên}` | Đánh giá kèm ảnh |
| `POST /me/events`, `/me/profile`, `/me/suggest`, `/me/forget` | Gu ẩn danh: ghi nhớ, xem, gợi ý, xoá |
| `POST /route` | Chỉ đường (`start`, `end`, `mode`: `motorbike`, `walk`, `car`) |
| `/admin/places`, `/admin/progress`, `/admin/reviews` | Nhập liệu tay, cần `Authorization: Bearer <ADMIN_TOKEN>` |
| `GET /geocode/reverse`, `/geocode/search`, `/geocode/location` | Qua Goong, trống nếu chưa có key |

Tài liệu tương tác: http://localhost:8000/docs

## Giới hạn hiện tại

- Phần lớn địa điểm trên OSM không ghi giờ mở cửa. Bộ lọc "Đang mở" chỉ trả nơi chắc chắn
  đang mở và cho biết bao nhiêu nơi bị ẩn. Cần nhập tay giờ cho các quán nổi bật (mục 11).
- Vùng nhập là 3 khung chữ nhật gần đúng, vì cấp quận đã bỏ từ 01/07/2025.
- Giờ ngày lễ (`PH`) và cú pháp `opening_hours` phức tạp chưa hỗ trợ; được coi là "chưa rõ".
- Chưa có tài khoản, nên lịch sử khu vực chỉ lưu trong trình duyệt.
- Mới giới hạn tần suất cho chat, link, đánh giá và chỉ đường; chưa giới hạn các API đọc (cần
  trước khi mở công khai).
- Chat mới thử tay vài lượt qua OpenRouter; bộ 50 câu hỏi mẫu (mục 16) chưa có.
- Phần lớn quán chưa có tag, nên mong muốn như "rooftop" hay "sôi động" thường được ghi là chưa
  thấy trong dữ liệu.
- Cuộc trò chuyện chỉ được bảo vệ bằng mã ngẫu nhiên; dữ liệu quá 180 ngày bị xoá khi có lượt
  chat mới.
- `/admin` dùng một token chung, không biết ai đã sửa gì. Thay bằng tài khoản và phân quyền khi
  có đăng nhập.

## Nguồn dữ liệu

Dữ liệu địa điểm © những người đóng góp [OpenStreetMap](https://www.openstreetmap.org/copyright),
giấy phép ODbL. Bản đồ nền mặc định từ [OpenFreeMap](https://openfreemap.org).
