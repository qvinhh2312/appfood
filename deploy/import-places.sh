#!/bin/sh
# Chạy trên máy chủ mới (đã `up`, chưa có quán nào): nạp file do export-places.sh tạo.
#   sh deploy/import-places.sh places.dump
set -eu
[ $# -eq 1 ] && [ -s "$1" ] || { echo "Cách dùng: sh deploy/import-places.sh <places.dump>" >&2; exit 2; }
src="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"
cd "$(dirname "$0")"
count="$(docker compose exec -T db psql -U appfood -d appfood -tAc 'select count(*) from places')"
[ "$count" = "0" ] || { echo "Máy chủ đã có $count quán, không nạp đè." >&2; exit 1; }
# Một giao dịch: lỗi giữa chừng thì không có gì được ghi.
docker compose exec -T db pg_restore -U appfood -d appfood --data-only --single-transaction --exit-on-error < "$src"
echo "Đã nạp $(docker compose exec -T db psql -U appfood -d appfood -tAc 'select count(*) from places') quán"
