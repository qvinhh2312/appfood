"""Kiểm thử tích hợp: cần Postgres đã migrate (đặt RUN_DB_TESTS=1)."""

import os

import pytest
from conftest import LAT, LNG, fake

from app.config import settings
from app.jobs.import_osm import save

pytestmark = pytest.mark.skipif(not os.getenv("RUN_DB_TESTS"), reason="cần Postgres")


def search(client, **params):
    response = client.get("/places/search", params={"lat": LAT, "lng": LNG, **params})
    assert response.status_code == 200, response.text
    return response.json()


def names(result):
    return [p["name"] for p in result["places"]]


def test_radius_and_distance_order(client):
    result = search(client, radius_m=1000)
    assert names(result) == ["Cà phê Mở", "Quán Không Rõ", "Phở Đóng"]
    assert result["total"] == 3


def test_open_now_hides_unknown_and_counts_it(client):
    result = search(client, radius_m=1000, open_now=True)
    assert names(result) == ["Cà phê Mở"]
    assert result["unknown_hours"] == 1


def test_category_and_unaccented_name(client):
    assert names(search(client, category="restaurant")) == ["Phở Đóng"]
    assert names(search(client, q="ca phe", radius_m=10000)) == ["Cà phê Mở", "Cà phê Xa"]
    assert names(search(client, q="%")) == []


def test_unknown_tag_matches_nothing(client):
    assert search(client, tags="wifi")["total"] == 0


@pytest.mark.parametrize("radius", [199, 10001])
def test_radius_limits(client, radius):
    response = client.get("/places/nearby", params={"lat": LAT, "lng": LNG, "radius_m": radius})
    assert response.status_code == 422


def test_detail(client):
    place = search(client)["places"][0]
    assert client.get(f"/places/{place['id']}").json()["is_open"] is True
    assert client.get("/places/00000000-0000-0000-0000-000000000000").status_code == 404


TOKEN = "token-chi-dung-cho-kiem-thu"
AUTH = {"Authorization": f"Bearer {TOKEN}"}


@pytest.fixture
def admin(client, monkeypatch):
    monkeypatch.setattr(settings, "admin_token", TOKEN)
    return client


def place_id(client, name):
    return search(client, q=name, radius_m=10000)["places"][0]["id"]


def test_admin_disabled_without_token(client, monkeypatch):
    monkeypatch.setattr(settings, "admin_token", "")
    assert client.get("/admin/places", headers=AUTH).status_code == 503


@pytest.mark.parametrize("headers", [{}, {"Authorization": "Bearer sai"}])
def test_admin_rejects_bad_token(admin, headers):
    assert admin.get("/admin/places", headers=headers).status_code == 401
    assert admin.post("/admin/places", headers=headers, json={}).status_code == 401


def test_manual_edit_survives_osm_reimport(admin):
    pid = place_id(admin, "Khong Ro")
    body = {"opening_hours": "24/7", "tags": ["yen_tinh", "wifi_manh"]}
    saved = admin.patch(f"/admin/places/{pid}", headers=AUTH, json=body)
    assert saved.status_code == 200, saved.text
    assert saved.json()["edited_fields"] == ["opening_hours"]

    reimport = fake(2, LAT + 0.001, amenity="cafe", name="Quán Đổi Tên", opening_hours="Mo off")
    admin.portal.call(save, [reimport])

    after = admin.get(f"/places/{pid}").json()
    assert after["name"] == "Quán Đổi Tên"  # trường không sửa tay vẫn theo OSM
    assert after["opening_hours"] == "24/7" and after["is_open"] is True
    assert after["tags"] == ["wifi_manh", "yen_tinh"]
    assert after["data_updated_at"] == saved.json()["data_updated_at"]
    assert search(admin, tags=["yen_tinh", "wifi_manh"])["total"] == 1


@pytest.mark.parametrize("body", [{"opening_hours": "sáng đến tối"}, {"tags": ["pho"]}])
def test_admin_rejects_bad_values(admin, body):
    pid = place_id(admin, "Ca phe Mo")
    assert admin.patch(f"/admin/places/{pid}", headers=AUTH, json=body).status_code == 422
    assert admin.get(f"/places/{pid}").json()["opening_hours"] == "24/7"


def test_create_then_close_place(admin):
    body = {"name": "Bún Mới", "category": "restaurant", "location": {"lat": LAT, "lng": LNG}}
    created = admin.post("/admin/places", headers=AUTH, json={**body, "tags": ["bun_cha"]})
    assert created.status_code == 201, created.text
    assert created.json()["source"] == "manual"
    assert names(search(admin, q="bun moi")) == ["Bún Mới"]

    url = f"/admin/places/{created.json()['id']}"
    assert admin.patch(url, headers=AUTH, json={"status": "closed_perm"}).status_code == 200
    assert search(admin, q="bun moi")["total"] == 0


def test_changing_category_drops_invalid_tags(admin):
    pid = place_id(admin, "Ca phe Xa")
    url = f"/admin/places/{pid}"
    admin.patch(url, headers=AUTH, json={"tags": ["rooftop"]})
    changed = admin.patch(url, headers=AUTH, json={"category": "restaurant"}).json()
    assert changed["tags"] == []


def test_ready(client):
    assert client.get("/health/ready").json() == {"status": "ok"}


def test_by_name(client):
    names = [p["name"] for p in client.get("/places/by-name", params={"q": "ca phe mo"}).json()]
    assert "Cà phê Mở" in names
    assert client.get("/places/by-name", params={"q": "a"}).status_code == 422
    assert client.get("/places/by-name", params={"q": "%%"}).json() == []


def test_auto_check_queue(admin):
    from sqlalchemy import update

    from app.db import SessionLocal
    from app.models import Place

    async def mark(name, status, priority):
        async with SessionLocal() as session:
            checks = [{"key": "vi_tri", "level": "fail", "text": "Toạ độ lệch"}]
            await session.execute(
                update(Place)
                .where(Place.name == name, Place.source == "test")
                .values(
                    auto_status=status, auto_score=30, auto_priority=priority, auto_checks=checks
                )
            )
            await session.commit()

    admin.portal.call(mark, "Cà phê Mở", "conflict", 20_000_000)
    admin.portal.call(mark, "Phở Đóng", "ok", 0)

    def listed(state, q):
        response = admin.get("/admin/places", headers=AUTH, params={"state": state, "q": q})
        assert response.status_code == 200, response.text
        return response.json()["places"]

    queued = [p for p in listed("review", "Ca phe Mo") if p["name"] == "Cà phê Mở"]
    assert len(queued) == 1
    assert queued[0]["auto_checks"][0]["level"] == "fail"
    assert "Phở Đóng" not in [p["name"] for p in listed("review", "Pho Dong")]
    ok = [p for p in listed("auto_ok", "Pho Dong") if p["name"] == "Phở Đóng"]
    assert ok and ok[0]["verified_at"] is None  # máy khớp không phải người đã kiểm

    pid = queued[0]["id"]
    assert admin.patch(f"/admin/places/{pid}", headers=AUTH, json={}).status_code == 200
    assert pid not in [p["id"] for p in listed("review", "Ca phe Mo")]
