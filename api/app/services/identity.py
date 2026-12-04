"""Định danh của một lượt gọi: một nơi duy nhất đọc IP và băm mã máy.

IP chỉ là tín hiệu để đếm lượt, không phải tài khoản, và chỉ lưu ở dạng băm (services/limits.py).
Mã máy dùng khoá riêng: đổi khoá băm IP không làm mất quán người dùng đã lưu.
"""

import hashlib
import hmac
import ipaddress
import secrets
import uuid

from fastapi import Request

from app.config import settings

# Chỉ môi trường phát triển mới thiếu được khoá (config.py chặn production). Không đặt
# DEVICE_HASH_SECRET thì dùng khoá IP như trước, để dữ liệu đã lưu trên máy không mất.
_DEVICE_SECRET = (
    settings.device_hash_secret or settings.ip_hash_secret or secrets.token_hex(32)
).encode()

Address = ipaddress.IPv4Address | ipaddress.IPv6Address


def device_hash(device: uuid.UUID) -> str:
    return hmac.new(_DEVICE_SECRET, f"device:{device}".encode(), hashlib.sha256).hexdigest()[:32]


def _parse(text: str) -> Address | None:
    try:
        address = ipaddress.ip_address(text)
    except ValueError:
        return None
    return getattr(address, "ipv4_mapped", None) or address


def _trusted(address: Address) -> bool:
    return any(address in network for network in settings.proxy_networks)


def client_ip(request: Request) -> str:
    """Mạng của người gọi, dùng để đếm lượt.

    X-Forwarded-For ai cũng tự viết được, nên chỉ đọc khi kết nối đến từ proxy đã khai trong
    TRUSTED_PROXIES, và đi từ phải sang: phần bên phải do proxy của mình ghi, bên trái là lời kể
    của người gọi. IPv6 tính theo /64 vì một người thường được cấp cả dải đó.
    """
    peer = request.client.host if request.client else "unknown"
    address = _parse(peer)
    if address is None:
        return peer
    if _trusted(address):
        hops = ",".join(request.headers.getlist("x-forwarded-for")).split(",")
        for hop in reversed(hops):
            found = _parse(hop.strip())
            if found is None:
                break
            address = found
            if not _trusted(found):
                break
    if address.version == 6:
        return str(ipaddress.ip_network(f"{address}/64", strict=False))
    return str(address)
