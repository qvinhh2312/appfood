"""Danh sách đặt tên và link chia sẻ."""

import os
import uuid

import pytest
from conftest import signed
from test_reports import AUTH, public, reported, resolve
from test_reviews import first_cafe, site  # noqa: F401

from app.config import settings

needs_db = pytest.mark.skipif(not os.getenv("RUN_DB_TESTS"), reason="cần Postgres và Redis")


@pytest.fixture(autouse=True)
def quota(monkeypatch):
    monkeypatch.setattr(settings, "report_daily_limit_total", 10**9)


def lists(client, headers, **params):
    found = client.get("/me/lists", headers=headers, params=params)
    assert found.status_code == 200, found.text
    return found.json()


def make(client, headers, name="Cuối tuần"):
    made = client.post("/me/lists", json={"name": name}, headers=headers)
    assert made.status_code == 201, made.text
    return made.json()


def share(client, headers, list_id, on=True):
    changed = client.put(f"/me/lists/{list_id}", json={"shared": on}, headers=headers)
    assert changed.status_code == 200, changed.text
    return changed.json()["share"]


@needs_db
def test_defaults_come_first_and_names_stay_unique(site, people):  # noqa: F811
    assert site.get("/me/lists").status_code == 401
    mine = signed(people())
    first = lists(site, mine)
    assert [(one["kind"], one["name"], one["share"]) for one in first] == [
        ("want", "Muốn đi", None),
        ("been", "Đã đi", None),
    ]
    made = make(site, mine, "  Cuối tuần ")
    assert made["name"] == "Cuối tuần"
    assert [one["id"] for one in lists(site, mine)] == [first[0]["id"], first[1]["id"], made["id"]]

    for taken in ("cuối TUẦN", "muốn đi"):
        assert site.post("/me/lists", json={"name": taken}, headers=mine).status_code == 409
    assert site.post("/me/lists", json={"name": "   "}, headers=mine).status_code == 422
    one = f"/me/lists/{made['id']}"
    assert site.put(one, json={"name": "Cuối tuần"}, headers=mine).status_code == 200
    default = f"/me/lists/{first[0]['id']}"
    assert site.put(default, json={"name": "Khác"}, headers=mine).status_code == 422
    assert site.delete(default, headers=mine).status_code == 422


@needs_db
def test_items_belong_to_their_owner_only(site, people):  # noqa: F811
    place = first_cafe(site)
    mine, other = signed(people()), signed(people())
    made = make(site, mine)
    one = f"/me/lists/{made['id']}"
    item = {"place_id": place["id"]}
    for _ in range(2):  # thêm hai lần vẫn là một quán
        assert site.post(f"{one}/items", json=item, headers=mine).status_code == 204
    detail = site.get(one, headers=mine).json()
    assert detail["count"] == 1 and [p["id"] for p in detail["places"]] == [place["id"]]
    asked = lists(site, mine, place_id=place["id"])
    assert [entry["has"] for entry in asked] == [False, False, True]

    for method, url, body in (
        ("GET", one, None),
        ("DELETE", one, None),
        ("POST", f"{one}/items", item),
        ("DELETE", f"{one}/items/{place['id']}", None),
        ("PUT", one, {"shared": True}),
    ):
        assert site.request(method, url, json=body, headers=other).status_code == 404

    gone = {"place_id": str(uuid.uuid4())}
    assert site.post(f"{one}/items", json=gone, headers=mine).status_code == 404
    assert site.delete(f"{one}/items/{place['id']}", headers=mine).status_code == 204
    assert site.get(one, headers=mine).json()["places"] == []
    assert site.delete(one, headers=mine).status_code == 204
    assert site.get(one, headers=mine).status_code == 404


@needs_db
def test_shared_link_reads_without_login_and_dies_when_turned_off(site, people):  # noqa: F811
    place = first_cafe(site)
    account = people()
    mine = signed(account)
    device = account.json()["account"]["device"]
    site.post("/me/events", json={"device": device, "place_id": place["id"], "kind": "save"})
    note = {"device": device, "place_id": place["id"], "note": "Chỉ mình thấy"}
    assert site.post("/me/note", json=note).status_code == 204
    want = lists(site, mine)[0]
    assert want["count"] == 1

    token = share(site, mine, want["id"])
    assert share(site, mine, want["id"]) == token  # bật lại không đổi link
    seen = site.get(f"/lists/{token}")
    assert seen.status_code == 200 and "Chỉ mình thấy" not in seen.text
    body = seen.json()
    assert body["name"] == "Muốn đi" and body["owner"] == "Thử" and body["mine"] is False
    assert body["person_id"] is None  # hồ sơ kín thì không dẫn tới trang cá nhân
    assert [p["id"] for p in body["places"]] == [place["id"]]
    assert site.get(f"/lists/{token}", headers=mine).json()["mine"] is True

    assert share(site, mine, want["id"], on=False) is None
    assert site.get(f"/lists/{token}").status_code == 404
    assert share(site, mine, want["id"]) != token  # link cũ không sống lại


@needs_db
def test_shared_list_can_be_reported_and_blocked_people_cannot_open_it(site, people):  # noqa: F811
    owner, owner_id = public(site, people)
    reader, reader_id = public(site, people)
    made = make(site, owner, "Mua follow ib mình")
    token = share(site, owner, made["id"])
    url = f"/lists/{token}/report"
    assert site.post(url, json={"reason": "spam"}).status_code == 401
    assert site.post(url, json={"reason": "spam"}, headers=owner).status_code == 422
    assert site.post(url, json={"reason": "spam"}, headers=reader).status_code == 202
    item = reported(site, owner_id)
    assert "Mua follow ib mình" in item["detail"]

    assert site.put(f"/people/{reader_id}/block", headers=owner).status_code == 204
    assert site.get(f"/lists/{token}", headers=reader).status_code == 404
    assert site.get(f"/lists/{token}").status_code == 200

    assert resolve(site, "person", owner_id, action="make_private").status_code == 204
    assert site.get(f"/lists/{token}").status_code == 404
    assert lists(site, owner)[2]["share"] is None
    assert site.get("/admin/actions", headers=AUTH).json()[0]["detail"]["did"] == "make_private"


@needs_db
def test_sharing_counts_as_social_loop(site, people):  # noqa: F811
    mine = signed(people())

    def social():
        found = site.get("/admin/metrics", headers=AUTH).json()
        detail = next(m for m in found if m["key"] == "social")["detail"]
        return int(detail.split()[0])

    before = social()
    share(site, mine, make(site, mine)["id"])
    assert social() == before + 1
