# appfood

Trợ lý gợi ý địa điểm ăn uống, cafe tại Hà Nội. Thiết kế đầy đủ: [design.md](design.md).

Đã có **giai đoạn 1** (nền móng và dữ liệu): bản đồ, ghim vị trí và bán kính, lọc theo loại
và "đang mở", tìm theo tên không dấu, lịch sử khu vực, nhập dữ liệu từ OpenStreetMap,
trang nhập liệu tay tại `/admin`.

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
| `GET /tags` | Danh sách tiêu chí theo loại quán |
| `/admin/places`, `/admin/progress` | Nhập liệu tay, cần `Authorization: Bearer <ADMIN_TOKEN>` |
| `GET /geocode/reverse`, `/geocode/search`, `/geocode/location` | Qua Goong, trống nếu chưa có key |

Tài liệu tương tác: http://localhost:8000/docs

## Giới hạn hiện tại

- Phần lớn địa điểm trên OSM không ghi giờ mở cửa. Bộ lọc "Đang mở" chỉ trả nơi chắc chắn
  đang mở và cho biết bao nhiêu nơi bị ẩn. Cần nhập tay giờ cho các quán nổi bật (mục 11).
- Vùng nhập là 3 khung chữ nhật gần đúng, vì cấp quận đã bỏ từ 01/07/2025.
- Giờ ngày lễ (`PH`) và cú pháp `opening_hours` phức tạp chưa hỗ trợ; được coi là "chưa rõ".
- Chưa có tài khoản, nên lịch sử khu vực chỉ lưu trong trình duyệt.
- Chưa giới hạn tần suất gọi API (cần trước khi mở công khai).
- `/admin` dùng một token chung, không biết ai đã sửa gì. Thay bằng tài khoản và phân quyền khi
  có đăng nhập.

## Nguồn dữ liệu

Dữ liệu địa điểm © những người đóng góp [OpenStreetMap](https://www.openstreetmap.org/copyright),
giấy phép ODbL. Bản đồ nền mặc định từ [OpenFreeMap](https://openfreemap.org).
