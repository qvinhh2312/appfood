"""Kiểm dữ liệu quán."""

import os

import pytest
from conftest import LAT, LNG, fake
from test_reviews import TOKEN, site  # noqa: F401

from app.jobs.import_osm import save

needs_db = pytest.mark.skipif(not os.getenv("RUN_DB_TESTS"), reason="cần Postgres và Redis")
AUTH = {"Authorization": f"Bearer {TOKEN}"}


def add(client, name, category="cafe", lat=LAT - 0.01, **extra):
    body = {"name": name, "category": category, "location": {"lat": lat, "lng": LNG}} | extra
    made = client.post("/admin/places", json=body, headers=AUTH)
    assert made.status_code == 201, made.text
    return made.json()["id"]


def found(report, key):
    check = next(c for c in report["checks"] if c["key"] == key)
    assert check["count"] >= len(check["places"])
    return {p["id"]: p for p in check["places"]}


@needs_db
def test_data_check_points_at_places_worth_opening(site):  # noqa: F811
    assert site.get("/admin/data-check").status_code == 401
    assert site.get("/admin/data-check?area=ha-dong", headers=AUTH).status_code == 422
    first = add(site, "Tiệm Trà Sương Mai")
    second = add(site, "tiem tra suong mai", lat=LAT - 0.0101)  # cách chừng 11 m
    far = add(site, "Tiệm Trà Sương Mai", lat=LAT - 0.02)
    phone = add(site, "Bún chả Cô Ba 0912 345 678", category="restaurant")
    cafe = add(site, "Cà phê Góc Nhỏ", category="restaurant")
    food = add(site, "Phở Gia Truyền", category="cafe")
    street = add(site, "Phố Xưa", category="cafe")
    # Trang quản trị không cho lưu giờ sai, nên giờ lạ chỉ tới từ đường nhập dữ liệu ngoài.
    odd = fake(91, LAT - 0.015, amenity="cafe", name="Quán Giờ Lạ", opening_hours="mở khi nào vui")
    site.portal.call(save, [odd])

    report = site.get("/admin/data-check?area=", headers=AUTH).json()
    duplicates = found(report, "duplicate")
    assert {first, second} & duplicates.keys() and far not in duplicates
    pair = duplicates.get(first) or duplicates[second]
    assert "Cách" in pair["detail"]
    assert phone in found(report, "phone")
    mismatched = found(report, "category")
    assert {cafe, food} <= mismatched.keys() and street not in mismatched
    unread = {p["name"]: p["detail"] for p in found(report, "hours").values()}
    assert unread["Quán Giờ Lạ"] == "mở khi nào vui"
    assert first in found(report, "outside")  # quán thử nằm giữa vịnh Bắc Bộ

    district = site.get("/admin/data-check", headers=AUTH).json()
    assert phone not in found(district, "phone") and district["total"] < report["total"]
    assert district["missing"]["Chưa ai kiểm"] <= district["total"]
