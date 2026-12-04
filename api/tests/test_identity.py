"""Định danh: IP sau reverse proxy, khoá băm, và giới hạn của /geocode."""

import os
import re
import uuid
from pathlib import Path
from types import SimpleNamespace

import pytest
from pydantic import ValidationError
from starlette.datastructures import Headers

from app.config import Settings, settings
from app.services import geocoding, identity, limits

needs_db = pytest.mark.skipif(not os.getenv("RUN_DB_TESTS"), reason="cần Postgres và Redis")
PROXY = "172.18.0.2"
LONG = "x" * 32


def call(peer: str, forwarded: str | None = None):
    headers = Headers({"x-forwarded-for": forwarded} if forwarded else {})
    return SimpleNamespace(client=SimpleNamespace(host=peer), headers=headers)


@pytest.fixture
def behind_proxy(monkeypatch):
    monkeypatch.setattr(settings, "trusted_proxies", "172.18.0.0/16, 10.0.0.1")


def test_forwarded_header_is_ignored_from_strangers(behind_proxy):
    assert identity.client_ip(call("203.0.113.9", "1.2.3.4")) == "203.0.113.9"


def test_forwarded_header_is_ignored_without_a_configured_proxy(monkeypatch):
    monkeypatch.setattr(settings, "trusted_proxies", "")
    assert identity.client_ip(call(PROXY, "1.2.3.4")) == PROXY


@pytest.mark.parametrize(
    "forwarded, found",
    [
        ("198.51.100.7", "198.51.100.7"),
        # Phần bên trái do người gọi tự viết: giả mạo không đổi được mình là ai.
        ("1.2.3.4, 198.51.100.7", "198.51.100.7"),
        ("198.51.100.7, 10.0.0.1", "198.51.100.7"),
        ("rac, 198.51.100.7", "198.51.100.7"),
        ("rac", PROXY),
        (None, PROXY),
    ],
)
def test_reads_the_caller_behind_our_proxy(behind_proxy, forwarded, found):
    assert identity.client_ip(call(PROXY, forwarded)) == found


def test_one_ipv6_household_counts_once(behind_proxy):
    first = identity.client_ip(call(PROXY, "2001:db8:1:2::1"))
    assert first == identity.client_ip(call(PROXY, "2001:db8:1:2:ffff::9")) == "2001:db8:1:2::/64"
    assert identity.client_ip(call("::ffff:203.0.113.9")) == "203.0.113.9"


def production(**secrets):
    return Settings(_env_file=None, app_env="production", **secrets)


def test_production_refuses_to_start_without_both_secrets():
    with pytest.raises(ValidationError, match="DEVICE_HASH_SECRET"):
        production(ip_hash_secret=LONG, device_hash_secret="")
    with pytest.raises(ValidationError, match="IP_HASH_SECRET"):
        production(ip_hash_secret="ngan", device_hash_secret=LONG)
    assert production(ip_hash_secret=LONG, device_hash_secret=LONG).app_env == "production"


def test_a_bad_proxy_list_stops_at_startup():
    with pytest.raises(ValidationError):
        Settings(_env_file=None, trusted_proxies="khong-phai-ip")


def test_device_code_does_not_depend_on_the_ip_key(monkeypatch):
    device = uuid.uuid4()
    before = identity.device_hash(device)
    monkeypatch.setattr(limits, "_SECRET", b"khoa-ip-khac")
    assert identity.device_hash(device) == before


def test_only_identity_reads_the_caller_address():
    routers = Path(__file__).resolve().parents[1] / "app" / "routers"
    pattern = re.compile(r"request\.client")
    assert [p.name for p in routers.glob("*.py") if pattern.search(p.read_text("utf-8"))] == []


@needs_db
def test_geocode_remembers_answers_and_caps_new_questions(client, monkeypatch):
    asked = []

    async def fake(q, lat, lng):
        asked.append(q)
        return [{"label": q, "ref": "r"}]

    monkeypatch.setattr(limits, "_SECRET", uuid.uuid4().bytes)
    monkeypatch.setattr(settings, "goong_api_key", "thu")
    monkeypatch.setattr(settings, "geocode_daily_limit", 2)
    monkeypatch.setattr(settings, "geocode_daily_limit_total", 10**9)
    monkeypatch.setattr(geocoding, "search_address", fake)

    for text in ["Hồ Tây", "  hồ   tây ", "Cầu Giấy"]:
        assert client.get("/geocode/search", params={"q": text}).status_code == 200
    assert asked == ["hồ tây", "cầu giấy"]
    assert client.get("/geocode/search", params={"q": "Mỹ Đình"}).status_code == 429
    # Câu đã nhớ không tốn lượt nên vẫn trả lời.
    assert client.get("/geocode/search", params={"q": "Hồ Tây"}).status_code == 200
