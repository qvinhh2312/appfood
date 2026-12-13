# Đưa Ngõ Ngon lên máy chủ rồi mời người đánh giá

Một máy chủ Linux chạy đủ: database, Redis, API, web và proxy tự bật HTTPS. Cấu hình ở
[deploy/](../deploy). Bộ này đã chạy thử trên máy phát triển (HTTP, cổng 8088): đăng ký, đánh giá
kèm ảnh, duyệt, sao lưu, xoá sạch rồi khôi phục. Chưa chạy trên máy chủ thật với tên miền thật.

## Cho xem thử khi chưa có máy chủ

Chạy bản production ngay trên máy phát triển rồi mở đường hầm tạm của Cloudflare
([deploy/compose.tunnel.yml](../deploy/compose.tunnel.yml)). `deploy/.env` đặt `SITE_ADDRESS=:80`,
`HTTP_PORT=127.0.0.1:8088`, `HTTPS_PORT=127.0.0.1:8444`; dữ liệu quán nạp như mục "Lần đầu".

```bash
docker compose -f deploy/compose.yml up -d --build --wait                              # thử ở http://localhost:8088
docker compose -f deploy/compose.yml -f deploy/compose.tunnel.yml up -d --wait        # MỞ ra internet
docker compose -f deploy/compose.yml -f deploy/compose.tunnel.yml logs tunnel         # xem địa chỉ https://….trycloudflare.com
docker compose -f deploy/compose.yml -f deploy/compose.tunnel.yml rm -sf tunnel       # đóng lại
```

Máy tắt hay ngủ thì người xem không vào được. Địa chỉ đổi mỗi lần mở lại. Đường hầm tạm không hỗ trợ
SSE theo tài liệu Cloudflare, nên mở xong phải thử trợ lý chat. Quá 200 yêu cầu cùng lúc thì bị chặn.
Muốn địa chỉ cố định thì dùng máy chủ thật theo các mục dưới.

Bản đưa cho người ngoài không kèm dữ liệu lấy từ Google Maps (điều khoản không cho bày trên bản đồ
khác). Sau khi nạp quán thì chạy:
`docker compose -f deploy/compose.yml exec -T db psql -U appfood -d appfood -c "DELETE FROM places WHERE origin ILIKE '%Google Maps%'"`

## Cần chuẩn bị

- Một máy chủ Ubuntu, nên từ 2 CPU, 4 GB RAM, 40 GB đĩa (dựng image web tốn RAM nhất).
- Một tên miền, bản ghi A trỏ về IP máy chủ. Mở cổng 80 và 443.
- Docker kèm Docker Compose (https://docs.docker.com/engine/install/ubuntu/).

## Lần đầu

Trên máy chủ:

```bash
git clone https://github.com/qvinhh2312/appfood.git && cd appfood
cp deploy/env.example deploy/.env && chmod 600 deploy/.env
nano deploy/.env      # điền SITE_ADDRESS, mật khẩu, hai khoá băm, ADMIN_TOKEN, CONTACT
docker compose -f deploy/compose.yml up -d --build --wait
```

Mang dữ liệu quán lên. Trên máy phát triển (Git Bash), rồi chép file sang máy chủ:

```bash
sh deploy/export-places.sh places.dump
scp places.dump <người dùng>@<máy chủ>:appfood/
```

Trên máy chủ:

```bash
sh deploy/import-places.sh places.dump
curl -s https://<tên miền>/api/health/ready     # {"status":"ok"}
```

Phường của địa chỉ đi theo file này nếu máy phát triển đã chạy `import_wards`. File xuất chỉ có quán và bài đăng đã gửi, không có tài khoản, đánh giá hay trò chuyện của ai.

## Sao lưu và khôi phục

```bash
sh deploy/backup.sh                       # vào backups/<ngày-giờ>/, giữ 14 bản
sh deploy/restore.sh backups/<ngày-giờ>   # XOÁ dữ liệu đang có rồi nạp bản đó, hỏi lại trước khi làm
```

Hẹn sao lưu mỗi đêm (`crontab -e`):

```
17 3 * * * cd /home/<người dùng>/appfood && sh deploy/backup.sh >> backups/nhat-ky.txt 2>&1
```

Bản sao lưu nằm cùng máy thì hỏng đĩa là mất cả hai. Mỗi tuần chép một bản ra ngoài (máy của bạn
hoặc kho lưu trữ khác). Cất riêng `deploy/.env`: mất `IP_HASH_SECRET`, `DEVICE_HASH_SECRET` là quán
khách đã lưu không khớp lại được.

## Cập nhật

```bash
sh deploy/backup.sh && git pull && docker compose -f deploy/compose.yml up -d --build --wait
```

Database tự nâng phiên bản trước khi API chạy. Đổi `CONTACT` hay `NEXT_PUBLIC_MAP_STYLE` thì cũng
phải dựng lại (`--build`).

Xem lỗi: `docker compose -f deploy/compose.yml logs --tail 100 api` (hoặc `web`, `proxy`).

## Trước khi gửi link cho mọi người

1. Mở trang trên điện thoại thật: bản đồ, "Quanh tôi", đăng ký, gửi một đánh giá kèm ảnh.
2. Điền `PILOT_STARTS_ON` (ngày mời người đầu tiên) trong `deploy/.env` rồi dựng lại API.
   Vào `https://<tên miền>/admin` bằng `ADMIN_TOKEN`, duyệt đánh giá đó. Mục "Tài khoản đội khảo
   sát" đánh dấu tài khoản của bạn, để đánh giá thử không tính vào chỉ tiêu.
3. Đọc `https://<tên miền>/rieng-tu` và kiểm địa chỉ liên hệ.
4. Bật trợ lý thì xem lại `CHAT_DAILY_LIMIT_TOTAL` và đặt giới hạn chi tiêu ở OpenRouter hoặc
   Anthropic. Link công khai là người lạ cũng hỏi được.
5. Nhiều người cùng một wifi đăng ký một lúc sẽ chạm `SIGNUP_DAILY_LIMIT` (5 mỗi mạng một ngày).
6. Hẹn cron sao lưu và thử `restore.sh` một lần khi dữ liệu còn ít.

Hằng ngày: xem tab "Đánh giá" và "Báo cáo" ở `/admin`. Đi khảo sát thì mở
`https://<tên miền>/admin/tai-cho` trên điện thoại.

Nhờ đánh giá: mở một quán, bấm "Nhờ người đã đến đánh giá", gửi link. Mỗi đánh giá chờ bạn duyệt.

## Google, Cloudflare

- Đăng nhập Google: tạo OAuth client loại "Web application", thêm `https://<tên miền>` vào
  Authorized JavaScript origins, điền `GOOGLE_CLIENT_ID`.
- Đặt Cloudflare phía trước thì phải khai dải IP Cloudflare là `trusted_proxies` trong
  `deploy/Caddyfile`, không thì mọi người bị đếm chung một mạng. Chưa làm sẵn.

## Chưa có

Khoá tài khoản vi phạm, quên mật khẩu (chưa gửi được email), theo dõi lỗi tập trung (Sentry),
lưu ảnh ra kho ngoài máy chủ.
