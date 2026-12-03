"""Ảnh đánh giá: đọc lại và ghi mới thành JPEG, nên EXIF (có toạ độ chụp) không được giữ."""

import io
import re
import uuid
from pathlib import Path

from PIL import Image, ImageOps, UnidentifiedImageError

from app.config import settings

MAX_BYTES = 8 * 1024 * 1024
MAX_SIDE = 1600
MAX_PIXELS = 40_000_000
NAME = re.compile(r"^[0-9a-f]{32}\.jpg$")


class PhotoError(Exception):
    pass


def folder() -> Path:
    path = Path(settings.upload_dir)
    path.mkdir(parents=True, exist_ok=True)
    return path


def clean(data: bytes) -> bytes:
    if len(data) > MAX_BYTES:
        raise PhotoError("Mỗi ảnh tối đa 8 MB.")
    try:
        with Image.open(io.BytesIO(data)) as image:
            if image.format not in {"JPEG", "PNG", "WEBP"}:
                raise PhotoError("Chỉ nhận ảnh JPG, PNG hoặc WebP.")
            if image.width * image.height > MAX_PIXELS:
                raise PhotoError("Ảnh quá lớn.")
            upright = ImageOps.exif_transpose(image).convert("RGB")
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError) as error:
        raise PhotoError("Tệp này không đọc được như một bức ảnh.") from error
    upright.thumbnail((MAX_SIDE, MAX_SIDE))
    out = io.BytesIO()
    upright.save(out, "JPEG", quality=82)
    return out.getvalue()


def save(data: bytes) -> str:
    name = f"{uuid.uuid4().hex}.jpg"
    (folder() / name).write_bytes(data)
    return name


def remove(names: list[str]) -> None:
    for name in names:
        if NAME.match(name):
            (folder() / name).unlink(missing_ok=True)
