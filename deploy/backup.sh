#!/bin/sh
# Sao lưu database và ảnh đánh giá.
#   sh deploy/backup.sh            ghi vào backups/<ngày-giờ>/ ở gốc repo, giữ 14 bản mới nhất
#   sh deploy/backup.sh <thư mục>  ghi vào <thư mục>/<ngày-giờ>/
set -eu
root="${1:-$(dirname "$0")/../backups}"
mkdir -p "$root"
root="$(cd "$root" && pwd)"
cd "$(dirname "$0")"

dest="$root/$(date +%Y%m%d-%H%M%S)"
mkdir "$dest"
# Bản sao lưu chứa email và nội dung người dùng: chỉ chủ máy đọc được.
chmod 700 "$dest"
docker compose exec -T db pg_dump -U appfood -d appfood -Fc > "$dest/db.dump"
docker compose run --rm --no-deps -T api tar -C /app/uploads -czf - . > "$dest/uploads.tar.gz"
# File rỗng hay cụt thì coi như chưa sao lưu được.
docker compose exec -T db pg_restore --list < "$dest/db.dump" > /dev/null
gzip -t "$dest/uploads.tar.gz"
echo "Đã sao lưu vào $dest"

ls -1d "$root"/????????-?????? 2>/dev/null | sort -r | tail -n +15 | while IFS= read -r old; do
  rm -rf -- "$old"
  echo "Đã bỏ bản cũ $old"
done
