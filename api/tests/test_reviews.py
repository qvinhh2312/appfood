"""Đánh giá kèm ảnh và chỉ đường; database và Redis thật (đặt RUN_DB_TESTS=1)."""

import io
import os
import uuid
from types import SimpleNamespace

import pytest
from conftest import LAT, LNG, signed
from PIL import Image
from sqlalchemy import select

from app.config import settings
from app.db import SessionLocal
from app.main import app
from app.models import Review
from app.routers.chat import get_optional_client
from app.services import limits, routing

needs_db = pytest.mark.skipif(not os.getenv("RUN_DB_TESTS"), reason="cần Postgres và Redis")
TOKEN = "t" * 32


def jpeg(with_exif=False):
    out = io.BytesIO()
    image = Image.new("RGB", (2400, 1200), "red")
    exif = Image.Exif()
    if with_exif:
        exif[0x010F] = "may-anh-bi-mat"
    image.save(out, "JPEG", exif=exif)
    return out.getvalue()


@pytest.fixture
def site(client, monkeypatch, tmp_path):
    monkeypatch.setattr(settings, "upload_dir", str(tmp_path))
    monkeypatch.setattr(settings, "admin_token", TOKEN)
    monkeypatch.setattr(limits, "_SECRET", uuid.uuid4().bytes)
    monkeypatch.setattr(settings, "review_daily_limit_total", 10**9)
    # Duyệt đánh giá có chữ sẽ gọi AI: trong test không bao giờ gọi thật.
    app.dependency_overrides[get_optional_client] = lambda: FakeRater()
    yield client
    app.dependency_overrides.pop(get_optional_client, None)


class FakeRater:
    def __init__(self):
        self.messages = self

    async def create(self, **request):
        scores = {"a_khong_gian": 5, "rooftop": 5, "bia_dat": 5}
        block = SimpleNamespace(type="tool_use", input={"scores": scores})
        return SimpleNamespace(content=[block])


def first_cafe(client):
    found = client.get("/places/search", params={"lat": LAT, "lng": LNG, "radius_m": 1000})
    return next(p for p in found.json()["places"] if p["name"] == "Cà phê Mở")


@needs_db
def test_review_waits_for_approval_then_shows_with_photo(site, people, tmp_path):
    place = first_cafe(site)
    url = f"/places/{place['id']}/reviews"
    assert site.post(url, data={"rating": 5}).status_code == 401  # phải đăng nhập
    mine = signed(people())
    sent = site.post(
        url,
        headers=mine,
        data={
            "rating": 4,
            "text": "Mái sân thượng thoáng",
            "tags": "rooftop",
            "lat": LAT,
            "lng": LNG,
        },
        files=[("photos", ("a.jpg", jpeg(with_exif=True), "image/jpeg"))],
    )
    assert sent.status_code == 202, sent.text
    assert sent.json()["verified"] is True
    assert site.get(url).json() == []
    assert site.post(url, data={"rating": 5}, headers=mine).status_code == 409

    auth = {"Authorization": f"Bearer {TOKEN}"}
    waiting = site.get("/admin/reviews", headers=auth).json()["reviews"]
    review = next(r for r in waiting if r["place_id"] == place["id"])
    name = review["photos"][0]
    assert site.get(f"/photos/{name}").status_code == 404  # chưa duyệt thì không xem được
    stored = (tmp_path / name).read_bytes()
    assert b"may-anh-bi-mat" not in stored
    assert max(Image.open(io.BytesIO(stored)).size) == 1600

    site.put(f"/admin/reviews/{review['id']}", json={"status": "approved"}, headers=auth)
    assert site.get(url).json()[0]["tags"] == ["rooftop"]

    async def read_aspects():
        async with SessionLocal() as session:
            return await session.scalar(
                select(Review.aspects).where(Review.id == uuid.UUID(review["id"]))
            )

    assert site.portal.call(read_aspects) == {"a_khong_gian": 5, "rooftop": 5}
    assert site.get(f"/photos/{name}").status_code == 200
    updated = first_cafe(site)
    assert (updated["rating"], updated["review_count"], updated["cover"]) == (4.0, 1, name)
    ranked = site.post(
        "/search/criteria",
        json={
            "area": {"lat": LAT, "lng": LNG, "radius_m": 1000},
            "criteria": {"category": "cafe", "preferred": ["rooftop"]},
        },
    ).json()["matches"]
    assert (ranked[0]["matched"], ranked[0]["guessed"]) == (["Rooftop"], [])

    site.put(f"/admin/reviews/{review['id']}", json={"status": "rejected"}, headers=auth)
    assert not (tmp_path / name).exists()
    assert first_cafe(site)["review_count"] == 0


@needs_db
def test_review_rejects_non_images_and_far_check_in(site, people):
    place = first_cafe(site)
    url = f"/places/{place['id']}/reviews"
    mine = signed(people())
    svg = [("photos", ("a.jpg", b"<svg/>", "image/jpeg"))]
    bad = site.post(url, data={"rating": 3}, files=svg, headers=mine)
    assert bad.status_code == 422
    far = site.post(url, data={"rating": 3, "lat": LAT + 0.1, "lng": LNG}, headers=mine)
    assert far.json()["verified"] is False


def test_parses_a_valhalla_trip():
    # "_p~iF~ps|U_ulLnnqC" là ví dụ chuẩn của thuật toán polyline (độ chính xác 5).
    assert routing.decode_polyline("_p~iF~ps|U_ulLnnqC", 5) == [[-120.2, 38.5], [-120.95, 40.7]]


@needs_db
def test_route_uses_the_routing_server(site, monkeypatch):
    async def fake(start, end, mode):
        assert mode == "motorbike"
        return {"distance_m": 500, "duration_s": 90, "points": [[107.5, 20.0]], "steps": []}

    monkeypatch.setattr(routing, "route", fake)
    body = {"start": {"lat": LAT, "lng": LNG}, "end": {"lat": LAT + 0.01, "lng": LNG}}
    assert site.post("/route", json=body).json()["distance_m"] == 500
    body["end"]["lat"] = LAT + 3
    assert site.post("/route", json=body).status_code == 422
