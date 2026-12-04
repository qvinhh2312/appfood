#!/bin/sh
# Chạy trên máy phát triển: xuất riêng dữ liệu quán để mang lên máy chủ mới.
# Không kèm tài khoản, đánh giá, trò chuyện hay thói quen của ai.
#   sh deploy/export-places.sh [places.dump]
set -eu
out="${1:-places.dump}"
cd_root="$(dirname "$0")/.."
docker compose -f "$cd_root/docker-compose.yml" exec -T db \
  pg_dump -U appfood -d appfood -Fc --data-only \
  -t places -t place_attributes -t social_links -t mentions > "$out"
echo "Đã xuất $out ($(wc -c < "$out") byte)"
