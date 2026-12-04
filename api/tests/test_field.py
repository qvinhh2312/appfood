"""Nhập liệu tại chỗ: quán quanh chỗ đứng, và nguồn của lần kiểm."""

import os

import pytest
from conftest import LAT, LNG
from test_reviews import TOKEN, first_cafe, site  # noqa: F401

needs_db = pytest.mark.skipif(not os.getenv("RUN_DB_TESTS"), reason="cần Postgres và Redis")
AUTH = {"Authorization": f"Bearer {TOKEN}"}


@needs_db
def test_nearby_places_come_closest_first_with_distance(site):  # noqa: F811
    here = {"lat": LAT, "lng": LNG}
    assert site.post("/admin/places/near", json=here).status_code == 401
    found = site.post("/admin/places/near", json=here, headers=AUTH).json()
    distances = [p["distance_m"] for p in found["places"]]
    assert distances == sorted(distances) and distances[0] == 0
    assert all(d <= 200 for d in distances)  # quán cách 5 km không hiện


@needs_db
def test_every_check_records_how_it_was_known(site):  # noqa: F811
    place = first_cafe(site)
    url = f"/admin/places/{place['id']}"
    body = {"opening_hours": "07:00-22:00", "tags": ["wifi_manh"], "verify_source": "seen"}
    saved = site.patch(url, json=body, headers=AUTH).json()
    assert saved["verify_source"] == "seen" and saved["verified_at"]
    public = site.get(f"/places/{place['id']}").json()
    assert public["verify_source"] == "seen" and public["verified_at"] == saved["verified_at"]
    log = site.get("/admin/actions", headers=AUTH).json()[0]
    assert log["detail"] == {"fields": ["opening_hours", "tags"], "source": "seen"}

    # Lần kiểm sau không ghi nguồn thì không mượn nguồn của lần trước.
    again = site.patch(url, json={}, headers=AUTH).json()
    assert again["verify_source"] is None and again["tags"] == ["wifi_manh"]
    assert site.patch(url, json={"verify_source": "guess"}, headers=AUTH).status_code == 422
    site.patch(url, json={"opening_hours": "24/7", "tags": []}, headers=AUTH)
