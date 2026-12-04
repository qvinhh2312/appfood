"""Đánh giá theo tiêu chí, sửa đánh giá, hồ sơ tiêu chí và tín hiệu cho người duyệt."""

import os

import pytest
from conftest import LAT, LNG, signed
from test_reviews import TOKEN, first_cafe, jpeg, site  # noqa: F401

needs_db = pytest.mark.skipif(not os.getenv("RUN_DB_TESTS"), reason="cần Postgres và Redis")
AUTH = {"Authorization": f"Bearer {TOKEN}"}


def waiting(client, place):
    found = client.get("/admin/reviews", headers=AUTH).json()["reviews"]
    return next(r for r in found if r["place_id"] == place["id"])


def approve(client, review, status="approved"):
    body = {"status": status, "updated_at": review["updated_at"]}
    return client.put(f"/admin/reviews/{review['id']}", json=body, headers=AUTH)


@needs_db
def test_ticked_criteria_build_the_place_profile(site, people):  # noqa: F811
    place = first_cafe(site)
    url = f"/places/{place['id']}/reviews"
    mine = signed(people())
    sent = site.post(
        url,
        headers=mine,
        data={
            "rating": 4.5,
            "criteria": ["wifi:good", "quietness:bad", "value:good"],
            "tags": ["yen_tinh", "ly_30_60k"],
        },
    )
    assert sent.status_code == 202, sent.text
    assert site.get(f"/places/{place['id']}/profile").json()["reviews"] == 0  # chưa duyệt

    review = waiting(site, place)
    # Khen wifi thành đặc điểm của quán; chê yên tĩnh thì gỡ đặc điểm dù có tick.
    assert review["tags"] == ["ly_30_60k", "wifi_manh"]
    assert "Tài khoản mới dưới 7 ngày" in review["signals"]
    assert approve(site, review).status_code == 200

    profile = site.get(f"/places/{place['id']}/profile").json()
    shares = {c["code"]: (c["good"], c["bad"], c["share"]) for c in profile["criteria"]}
    assert shares == {"wifi": (1, 0, 1.0), "quietness": (0, 1, 0.0), "value": (1, 0, 1.0)}
    assert profile["paid"] == [{"key": "ly_30_60k", "label": "30k đến 60k", "count": 1}]
    assert site.get(url).json()[0]["criteria"] == {"wifi": True, "quietness": False, "value": True}

    ranked = site.post(
        "/search/criteria",
        json={
            "area": {"lat": LAT, "lng": LNG, "radius_m": 1000},
            "criteria": {"category": "cafe", "preferred": ["wifi_manh"]},
        },
    ).json()["matches"]
    assert ranked[0]["place"]["id"] == place["id"] and ranked[0]["matched"] == ["Wifi mạnh"]
    approve(site, review, "rejected")


@needs_db
@pytest.mark.parametrize(
    "data",
    [
        {"criteria": ["taste:good"]},  # tiêu chí của quán ăn, không dùng cho cafe
        {"criteria": ["wifi:meh"]},
        {"criteria": ["wifi:good", "wifi:bad"]},
        {"tags": ["ly_30_60k", "ly_60_100k"]},
    ],
)
def test_rejects_choices_that_make_no_sense(site, people, data):  # noqa: F811
    url = f"/places/{first_cafe(site)['id']}/reviews"
    answer = site.post(url, headers=signed(people()), data={"rating": 4} | data)
    assert answer.status_code == 422


@needs_db
def test_sending_again_edits_and_needs_a_new_approval(site, people, tmp_path):  # noqa: F811
    place = first_cafe(site)
    url = f"/places/{place['id']}/reviews"
    mine = signed(people())
    assert site.get(f"{url}/mine", headers=mine).json() is None
    photo = [("photos", ("a.jpg", jpeg(), "image/jpeg"))]
    site.post(url, headers=mine, data={"rating": 2, "text": "Hơi ồn"}, files=photo)
    first = waiting(site, place)
    approve(site, first)

    edited = site.post(url, headers=mine, data={"rating": 5, "criteria": "wifi:good"})
    assert edited.json()["updated"] is True
    own = site.get(f"{url}/mine", headers=mine).json()
    assert (own["id"], own["rating"], own["status"]) == (first["id"], 5, "pending")
    assert own["photos"] == first["photos"]  # không bảo bỏ thì ảnh cũ còn
    assert site.get(url).json() == []

    # Người duyệt còn cầm bản cũ thì không được duyệt nhầm bản mới chưa đọc.
    assert approve(site, first).status_code == 409
    assert approve(site, waiting(site, place)).status_code == 200

    site.post(url, headers=mine, data={"rating": 5, "drop": own["photos"]})
    assert not (tmp_path / own["photos"][0]).exists()
    approve(site, waiting(site, place), "rejected")


@needs_db
def test_team_reviews_are_labelled(site, people):  # noqa: F811
    place = first_cafe(site)
    url = f"/places/{place['id']}/reviews"
    account = people()
    email = people.made[-1]
    body = {"email": email, "team": True}
    assert site.put("/admin/reviews/team", json=body, headers=AUTH).status_code == 204
    site.post(url, headers=signed(account), data={"rating": 4})
    review = waiting(site, place)
    assert "Đội khảo sát" in review["signals"]
    approve(site, review)
    assert site.get(url).json()[0]["team"] is True
    approve(site, review, "rejected")
