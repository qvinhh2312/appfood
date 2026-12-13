"""Thêm quán mới: tìm trùng, gửi, duyệt, từ chối, gộp vào quán có sẵn. Cần Postgres và Redis."""

# ruff: noqa: F811  (fixture `site` nhập từ test_reviews)

import os
import uuid

import pytest
from conftest import LAT, LNG, signed
from sqlalchemy import select
from test_reviews import TOKEN, first_cafe, jpeg, site  # noqa: F401

from app.config import settings
from app.db import SessionLocal
from app.models import Place, PlaceSuggestion
from app.routers import suggestions
from app.services import limits

needs_db = pytest.mark.skipif(not os.getenv("RUN_DB_TESTS"), reason="cần Postgres và Redis")
ADMIN = {"Authorization": f"Bearer {TOKEN}"}
NEW = {"name": "Quán Hẻm Nhỏ", "category": "cafe", "lat": LAT + 0.01, "lng": LNG, "rating": 4.5}


@pytest.fixture
def around(monkeypatch):
    # Dữ liệu thử nằm ngoài Hà Nội; mở khung bao và bỏ trần lượt gửi cho test.
    monkeypatch.setattr(suggestions, "BOX", (19.0, 106.0, 21.0, 108.5))
    monkeypatch.setattr(settings, "suggest_daily_limit", 100)
    monkeypatch.setattr(settings, "suggest_daily_limit_total", 10**9)
    monkeypatch.setattr(limits, "_SECRET", uuid.uuid4().bytes)


def send(site, headers, **extra):
    data = {**NEW, **extra}
    files = [("photos", ("a.jpg", jpeg(), "image/jpeg"))]
    return site.post("/suggestions", headers=headers, data=data, files=files)


def cleanup(site, name):
    async def go():
        async with SessionLocal() as session:
            for place in await session.scalars(select(Place).where(Place.name == name)):
                await session.delete(place)
            await session.commit()

    site.portal.call(go)


@needs_db
def test_same_finds_a_place_with_the_same_name_close_by(site, people, around):
    cafe = first_cafe(site)
    body = {"name": "Cà phê Mở", "lat": LAT, "lng": LNG}
    assert site.post("/suggestions/same", json=body).status_code == 401
    mine = signed(people())
    found = site.post("/suggestions/same", headers=mine, json=body).json()
    assert [p["id"] for p in found] == [cafe["id"]]
    other = site.post("/suggestions/same", headers=mine, json=body | {"name": "Lẩu Nấm Xanh"})
    assert other.json() == []
    far = site.post("/suggestions/same", headers=mine, json=body | {"lat": LAT + 0.01})
    assert far.json() == []  # cách hơn 1 km: không phải cùng chỗ


@needs_db
def test_a_new_place_waits_for_approval_then_appears_with_the_review(site, people, around):
    assert send(site, {}).status_code == 401
    mine = signed(people())
    assert send(site, mine, category="gara").status_code == 422
    assert send(site, mine, lat=10.0).status_code == 422  # ngoài Hà Nội
    assert send(site, mine, hours="mai ba gio").status_code == 422
    sent = send(site, mine, hours="07:00-22:00", tags="khong-co-tag-nay")
    assert sent.status_code == 422  # tag lạ
    sent = send(site, mine, text="Hẻm nhỏ mà ngồi rất đã", hours="07:00-22:00")
    assert sent.status_code == 202, sent.text
    assert send(site, mine).status_code == 409  # gửi lại đúng quán đó

    waiting = site.get("/suggestions/mine", headers=mine).json()
    assert [(s["name"], s["status"]) for s in waiting] == [("Quán Hẻm Nhỏ", "pending")]
    near = site.get("/places/search", params={"lat": NEW["lat"], "lng": LNG, "radius_m": 500})
    assert all(p["name"] != "Quán Hẻm Nhỏ" for p in near.json()["places"])

    assert site.get("/admin/suggestions").status_code == 401
    queue = site.get("/admin/suggestions", headers=ADMIN).json()
    item = next(s for s in queue if s["name"] == "Quán Hẻm Nhỏ")
    assert item["rating"] == 4.5 and item["opening_hours"] == "07:00-22:00" and item["photos"]
    assert "Tài khoản mới dưới 7 ngày" in item["signals"]
    assert (
        site.get(f"/admin/suggestions/photos/{item['photos'][0]}", headers=ADMIN).status_code == 200
    )

    done = site.put(f"/admin/suggestions/{item['id']}", headers=ADMIN, json={"status": "approved"})
    assert done.status_code == 200 and done.json()["status"] == "approved"
    assert (
        site.put(
            f"/admin/suggestions/{item['id']}", headers=ADMIN, json={"status": "rejected"}
        ).status_code
        == 409
    )

    near = site.get("/places/search", params={"lat": NEW["lat"], "lng": LNG, "radius_m": 500})
    place = next(p for p in near.json()["places"] if p["name"] == "Quán Hẻm Nhỏ")
    assert place["category"] == "cafe" and place["review_count"] == 1 and place["rating"] == 4.5
    shown = site.get(f"/places/{place['id']}/reviews").json()
    assert shown[0]["text"] == "Hẻm nhỏ mà ngồi rất đã" and shown[0]["photos"]
    assert site.get(f"/photos/{shown[0]['photos'][0]}").status_code == 200
    cleanup(site, "Quán Hẻm Nhỏ")


@needs_db
def test_rejecting_drops_the_photos_and_nothing_reaches_the_map(site, people, around, tmp_path):
    mine = signed(people())
    assert send(site, mine, name="Quán Bị Từ Chối").status_code == 202
    item = next(
        s
        for s in site.get("/admin/suggestions", headers=ADMIN).json()
        if s["name"] == "Quán Bị Từ Chối"
    )
    name = item["photos"][0]
    assert (tmp_path / name).exists()
    site.put(f"/admin/suggestions/{item['id']}", headers=ADMIN, json={"status": "rejected"})
    assert not (tmp_path / name).exists()
    assert site.get("/suggestions/mine", headers=mine).json()[0]["status"] == "rejected"
    near = site.get("/places/search", params={"lat": NEW["lat"], "lng": LNG, "radius_m": 500})
    assert all(p["name"] != "Quán Bị Từ Chối" for p in near.json()["places"])


@needs_db
def test_admin_can_merge_into_an_existing_place_and_it_lists_similar_ones(site, people, around):
    cafe = first_cafe(site)
    mine = signed(people())
    assert send(site, mine, name="Cà phê Mở", lat=LAT, text="Ngon").status_code == 202
    item = next(
        s for s in site.get("/admin/suggestions", headers=ADMIN).json() if s["name"] == "Cà phê Mở"
    )
    assert [p["id"] for p in item["similar"]] == [cafe["id"]]
    done = site.put(
        f"/admin/suggestions/{item['id']}",
        headers=ADMIN,
        json={"status": "approved", "same_as": cafe["id"]},
    )
    assert done.status_code == 200
    places = site.get("/places/search", params={"lat": LAT, "lng": LNG, "radius_m": 1000}).json()
    assert sum(p["name"] == "Cà phê Mở" for p in places["places"]) == 1  # không thêm bản trùng
    assert site.get(f"/places/{cafe['id']}/reviews").json()[0]["text"] == "Ngon"

    async def saved():
        async with SessionLocal() as session:
            return (await session.scalars(select(PlaceSuggestion.place_id))).all()

    assert uuid.UUID(cafe["id"]) in site.portal.call(saved)


@needs_db
def test_daily_limit_on_new_places(site, people, around, monkeypatch):
    monkeypatch.setattr(settings, "suggest_daily_limit", 1)
    mine = signed(people())
    assert send(site, mine, name="Quán Một").status_code == 202
    assert send(site, mine, name="Quán Hai").status_code == 429


@needs_db
def test_owner_sees_and_edits_a_pending_place_and_leaves_contact(site, people, around):
    mine, other = signed(people()), signed(people())
    sent = send(site, mine, text="Bản đầu", contact="Zalo 0900000000")
    assert sent.status_code == 202, sent.text
    item = site.get("/suggestions/mine", headers=mine).json()[0]
    assert item["contact"] == "Zalo 0900000000" and item["lat"] == NEW["lat"] and item["photos"]
    old = item["photos"][0]
    assert site.get(f"/suggestions/mine/photos/{old}", headers=mine).status_code == 200
    assert site.get(f"/suggestions/mine/photos/{old}", headers=other).status_code == 404
    assert site.get(f"/photos/{old}").status_code == 404  # chưa duyệt thì người lạ không thấy

    url = f"/suggestions/{item['id']}"
    data = {**NEW, "name": "Quán Hẻm Nhỏ Sửa", "text": "Bản sửa", "contact": "a@b.vn"}
    assert site.put(url, headers=other, data=data).status_code == 404
    done = site.put(url, headers=mine, data={**data, "keep": old})
    assert done.status_code == 200, done.text
    assert done.json()["name"] == "Quán Hẻm Nhỏ Sửa" and done.json()["photos"] == [old]
    # Bỏ ảnh cũ, thêm ảnh mới.
    files = [("photos", ("b.jpg", jpeg(), "image/jpeg"))]
    again = site.put(url, headers=mine, data=data, files=files).json()
    assert again["photos"] != [old] and len(again["photos"]) == 1 and again["contact"] == "a@b.vn"
    assert site.get(f"/suggestions/mine/photos/{old}", headers=mine).status_code == 404
    queue = site.get("/admin/suggestions", headers=ADMIN).json()
    shown = next(s for s in queue if s["id"] == item["id"])
    assert shown["text"] == "Bản sửa" and shown["contact"] == "a@b.vn"

    site.put(f"/admin/suggestions/{item['id']}", headers=ADMIN, json={"status": "rejected"})
    assert site.put(url, headers=mine, data=data).status_code == 409  # đã xử lý thì không sửa
    assert site.put(url, headers=mine, data={**data, "category": "gara"}).status_code in (409, 422)


@needs_db
def test_other_kind_is_typed_by_the_user_and_admin_picks_the_real_one(site, people, around):
    mine = signed(people())
    assert send(site, mine, category="other").status_code == 422  # chưa ghi loại gì
    assert (
        send(site, mine, category="other", kind_note="tạp hóa", tags="yen_tinh").status_code == 422
    )
    sent = send(site, mine, name="Tạp Hóa Bà Tám", category="other", kind_note="tạp hóa")
    assert sent.status_code == 202, sent.text
    item = site.get("/suggestions/mine", headers=mine).json()[0]
    assert item["category"] == "other" and item["kind_note"] == "tạp hóa"
    queue = site.get("/admin/suggestions", headers=ADMIN).json()
    shown = next(s for s in queue if s["id"] == item["id"])
    assert shown["kind_note"] == "tạp hóa"
    url = f"/admin/suggestions/{item['id']}"
    assert site.put(url, headers=ADMIN, json={"status": "approved"}).status_code == 422
    done = site.put(url, headers=ADMIN, json={"status": "approved", "category": "convenience"})
    assert done.status_code == 200, done.text
    near = site.get("/places/search", params={"lat": NEW["lat"], "lng": LNG, "radius_m": 500})
    place = next(p for p in near.json()["places"] if p["name"] == "Tạp Hóa Bà Tám")
    assert place["category"] == "convenience"
    cleanup(site, "Tạp Hóa Bà Tám")


@needs_db
def test_ticks_travel_with_the_place_into_the_review(site, people, around):
    mine = signed(people())
    codes = [c["code"] for c in site.get("/review-criteria?category=cafe").json()["criteria"]]
    assert codes
    assert send(site, mine, criteria="khong-co-ma:good").status_code == 422
    assert (
        send(
            site, mine, category="other", kind_note="tạp hóa", criteria=f"{codes[0]}:good"
        ).status_code
        == 422
    )
    sent = send(site, mine, name="Quán Tick Thử", criteria=[f"{codes[0]}:good", f"{codes[1]}:bad"])
    assert sent.status_code == 202, sent.text
    item = site.get("/suggestions/mine", headers=mine).json()[0]
    assert item["criteria"] == {codes[0]: True, codes[1]: False}
    done = site.put(f"/admin/suggestions/{item['id']}", headers=ADMIN, json={"status": "approved"})
    assert done.status_code == 200, done.text
    near = site.get("/places/search", params={"lat": NEW["lat"], "lng": LNG, "radius_m": 500})
    place = next(p for p in near.json()["places"] if p["name"] == "Quán Tick Thử")
    shown = site.get(f"/places/{place['id']}/reviews").json()
    assert shown[0]["criteria"] == {codes[0]: True, codes[1]: False}
    cleanup(site, "Quán Tick Thử")
