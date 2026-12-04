#!/bin/sh
# Khôi phục từ một bản sao lưu. XOÁ database và ảnh đang có rồi nạp lại.
#   sh deploy/restore.sh backups/<ngày-giờ>
set -eu
[ $# -eq 1 ] || { echo "Cách dùng: sh deploy/restore.sh <thư mục bản sao lưu>" >&2; exit 2; }
src="$(cd "$1" && pwd)"
[ -s "$src/db.dump" ] && [ -s "$src/uploads.tar.gz" ] || { echo "$src thiếu db.dump hoặc uploads.tar.gz" >&2; exit 1; }
gzip -t "$src/uploads.tar.gz"
cd "$(dirname "$0")"

if [ "${CONFIRM:-}" != "yes" ]; then
  printf 'Database và ảnh hiện tại sẽ bị thay bằng bản ở %s.\nGõ "khoi phuc" để tiếp tục: ' "$src"
  read -r answer
  [ "$answer" = "khoi phuc" ] || { echo "Đã dừng, chưa đổi gì."; exit 1; }
fi

docker compose up -d --wait db
# Đọc thử trước khi xoá gì.
docker compose exec -T db pg_restore --list < "$src/db.dump" > /dev/null
docker compose stop proxy api
docker compose exec -T db dropdb -U appfood --if-exists --force appfood
docker compose exec -T db createdb -U appfood appfood
docker compose exec -T db pg_restore -U appfood -d appfood --exit-on-error < "$src/db.dump"
docker compose run --rm --no-deps -T api sh -c 'find /app/uploads -mindepth 1 -delete && tar -C /app/uploads -xzf -' < "$src/uploads.tar.gz"
docker compose up -d --wait
echo "Đã khôi phục từ $src"
