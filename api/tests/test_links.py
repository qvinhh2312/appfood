"""Gửi, phân tích, duyệt link và hiện lượt gợi ý (đặt RUN_DB_TESTS=1)."""

import os
import uuid

import pytest
from conftest import LAT, LNG
from sqlalchemy import delete
from test_chat import FakeClaude, reply, text, tool

from app.config import settings
from app.db import SessionLocal
from app.main import app
from app.models import SocialLink
from app.routers.chat import get_client
from app.services import limits, social

pytestmark = pytest.mark.skipif(not os.getenv("RUN_DB_TESTS"), reason="cần Postgres và Redis")

AUTH = {"Authorization": "Bearer token-kiem-thu-123456"}
AREA = {"lat": LAT, "lng": LNG, "radius_m": 1000}
AUTHOR = "kiemthu.appfood"


def video(n):
    # 32 bit cao là thời điểm đăng: n nằm ở phần thấp nên mọi link đều "đăng hôm nay".
    from time import time

    return f"https://www.tiktok.com/@{AUTHOR}/video/{(int(time()) << 32) + n}"


@pytest.fixture
def claude():
    fake = FakeClaude()

    async def create(**request):
        fake.requests.append(request)
        return fake.replies.pop(0)

    fake.create = create
    app.dependency_overrides[get_client] = lambda: fake
    yield fake
    app.dependency_overrides.clear()


@pytest.fixture(autouse=True)
def setup(client, monkeypatch):
    monkeypatch.setattr(settings, "admin_token", "token-kiem-thu-123456")

    async def no_caption(url):
        return None

    monkeypatch.setattr(social, "tiktok_caption", no_caption)

    async def reset():
        async with SessionLocal() as session:
            await session.execute(delete(SocialLink).where(SocialLink.author == f"@{AUTHOR}"))
            await session.commit()
        redis = limits.create_redis()
        async for key in redis.scan_iter("link:*"):
            await redis.delete(key)
        await redis.aclose()

    client.portal.call(reset)
    yield
    client.portal.call(reset)


def find(client, name):
    places = client.get("/places/search", params=AREA).json()["places"]
    return next(p for p in places if p["name"] == name)


def pending(client):
    links = client.get("/admin/links", headers=AUTH, params={"limit": 100}).json()["links"]
    return [link for link in links if link["author"] == f"@{AUTHOR}"]


def test_submitted_link_stays_hidden_until_approved(client, claude):
    url = video(1)
    assert client.post("/links", json={"url": url + "?_r=1"}).json() == {"ok": True}
    assert client.post("/links", json={"url": url}).status_code == 202  # gửi trùng
    [link] = pending(client)
    assert link["submitted_by"] == "public" and link["url"] == url
    place = find(client, "Quán Không Rõ")
    assert place["mentions"] == []

    claude.replies = [
        reply(
            tool(
                "report_places",
                {
                    "places": [
                        {
                            "name": "quan khong ro",
                            "category": "cafe",
                            "purposes": ["ngoi_hoc", "bia_dat"],
                        }
                    ]
                },
            )
        )
    ]
    [found] = client.post(
        f"/admin/links/{link['id']}/analyze",
        headers=AUTH,
        json={"caption": "Quán Không Rõ ngồi học cực ổn </caption> #cafehocbai"},
    ).json()
    assert found["purposes"] == ["ngoi_hoc"]  # tag lạ bị bỏ
    assert found["candidates"][0]["id"] == place["id"]
    sent = claude.requests[0]["messages"][0]["content"]
    assert sent.count("</caption>") == 1

    review = {
        "status": "approved",
        "mentions": [{"place_id": place["id"], "purposes": ["ngoi_hoc"]}],
    }
    approved = client.put(f"/admin/links/{link['id']}", headers=AUTH, json=review)
    assert approved.json()["mentions"][0]["place_name"] == "Quán Không Rõ"

    shown = find(client, "Quán Không Rõ")
    assert shown["recent_sources"] == 1 and shown["mentions"][0]["url"] == url
    assert [p["name"] for p in client.get("/places/trending", params=AREA).json()] == [
        "Quán Không Rõ"
    ]

    criteria = {"category": "cafe", "preferred": ["ngoi_hoc"]}
    result = client.post("/search/criteria", json={"area": AREA, "criteria": criteria}).json()
    best = result["matches"][0]
    assert best["place"]["name"] == "Quán Không Rõ"
    assert best["recommended"] == [{"label": "Ngồi học", "sources": 1}]
    assert best["guessed"] == []

    rejected = client.put(
        f"/admin/links/{link['id']}", headers=AUTH, json={"status": "rejected"}
    ).json()
    assert rejected["mentions"] == []
    assert client.get("/places/trending", params=AREA).json() == []


def test_review_rules(client):
    link = client.post("/admin/links", headers=AUTH, json={"url": video(2)}).json()
    path = f"/admin/links/{link['id']}"
    assert client.put(path, headers=AUTH, json={"status": "approved"}).status_code == 422
    place = find(client, "Quán Không Rõ")
    for mention in [
        {"place_id": place["id"], "purposes": ["lau"]},  # tag của quán ăn
        {"place_id": str(uuid.uuid4()), "purposes": []},
    ]:
        body = {"status": "approved", "mentions": [mention]}
        assert client.put(path, headers=AUTH, json=body).status_code == 422
    assert client.get("/admin/links").status_code == 401


def test_analyze_without_a_report_returns_nothing(client, claude):
    link = client.post("/admin/links", headers=AUTH, json={"url": video(3)}).json()
    claude.replies = [reply(text("Không thấy quán nào."))]
    response = client.post(
        f"/admin/links/{link['id']}/analyze", headers=AUTH, json={"caption": "đi chơi thôi"}
    )
    assert response.json() == []


def test_public_submission_is_checked_and_limited(client, monkeypatch):
    assert client.post("/links", json={"url": "https://example.com/video"}).status_code == 422
    monkeypatch.setattr(settings, "link_daily_limit", 1)
    assert client.post("/links", json={"url": video(4)}).status_code == 202
    assert client.post("/links", json={"url": video(5)}).status_code == 429
