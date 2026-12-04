"""Hồ sơ công khai, theo dõi và nửa sao; database và Redis thật (đặt RUN_DB_TESTS=1)."""

import os

import pytest
from conftest import LAT, LNG, signed

pytestmark = pytest.mark.skipif(not os.getenv("RUN_DB_TESTS"), reason="cần Postgres và Redis")


def first_cafe(client):
    found = client.get("/places/search", params={"lat": LAT, "lng": LNG, "radius_m": 1000})
    return next(p for p in found.json()["places"] if p["name"] == "Cà phê Mở")


def account(client, people, name):
    response = people(name=name)
    headers = signed(response)
    return headers, response.json()["account"]


def test_private_by_default_then_followed_activity_shows(client, people):
    place = first_cafe(client)
    hers, her = account(client, people, "Người Kín")
    mine, _ = account(client, people, "Người Xem")
    assert her["public"] is False
    mark = {"device": her["device"], "place_id": place["id"], "kind": "been"}
    assert client.post("/me/events", json=mark).status_code == 204

    # Chưa bật công khai: không ai thấy, không theo dõi được, số đếm gộp vẫn có.
    assert client.get(f"/people/{her['id']}", headers=mine).status_code == 404
    assert client.put(f"/people/{her['id']}/follow", headers=mine).status_code == 404
    around = client.get(f"/places/{place['id']}/people").json()
    assert (around["been"], around["people"]) == (1, [])

    assert client.put("/account/public", json={"public": True}, headers=hers).json()["public"]
    assert client.put(f"/people/{her['id']}/follow", headers=mine).status_code == 204
    shown = client.get(f"/places/{place['id']}/people", headers=mine).json()["people"]
    assert [(p["name"], p["did"], p["followed"]) for p in shown] == [("Người Kín", "been", True)]
    profile = client.get(f"/people/{her['id']}", headers=mine).json()
    assert (profile["following"], profile["followers"], profile["been_count"]) == (True, 1, 1)
    assert [a["did"] for a in client.get("/feed", headers=mine).json()] == ["been"]
    mapped = client.get("/feed/places", headers=mine).json()
    assert [(m["place"]["name"], m["who"]["name"]) for m in mapped] == [("Cà phê Mở", "Người Kín")]
    found = client.get("/people", headers=mine).json()
    assert any(p["id"] == her["id"] and p["following"] for p in found)

    # Tắt công khai là biến mất khỏi bảng tin của người đang theo dõi.
    client.put("/account/public", json={"public": False}, headers=hers)
    assert client.get("/feed", headers=mine).json() == []
    assert client.delete(f"/people/{her['id']}/follow", headers=mine).status_code == 204


def test_following_needs_an_account_and_not_yourself(client, people):
    headers, me = account(client, people, "Một Mình")
    client.put("/account/public", json={"public": True}, headers=headers)
    assert client.put(f"/people/{me['id']}/follow").status_code == 401
    assert client.put(f"/people/{me['id']}/follow", headers=headers).status_code == 422
    assert client.get("/feed").status_code == 401


def test_half_stars_only(client, people):
    place = first_cafe(client)
    headers, _ = account(client, people, "Chấm Nửa Sao")
    url = f"/places/{place['id']}/reviews"
    for wrong in (0, 4.25, 5.5):
        assert client.post(url, data={"rating": wrong}, headers=headers).status_code == 422
    assert client.post(url, data={"rating": 4.5}, headers=headers).status_code == 202
    mine = client.get("/account/reviews", headers=headers).json()
    assert [r["rating"] for r in mine] == [4.5]
