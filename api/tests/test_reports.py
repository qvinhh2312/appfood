"""Báo sai thông tin, báo cáo đánh giá và người dùng, chặn, và nhật ký quản trị."""

import os

import pytest
from conftest import signed
from test_reviews import TOKEN, first_cafe, site  # noqa: F401
from test_structured_reviews import approve, waiting

from app.config import settings

needs_db = pytest.mark.skipif(not os.getenv("RUN_DB_TESTS"), reason="cần Postgres và Redis")
AUTH = {"Authorization": f"Bearer {TOKEN}"}


@pytest.fixture(autouse=True)
def quota(monkeypatch):
    monkeypatch.setattr(settings, "report_daily_limit_total", 10**9)


def reported(client, target):
    items = client.get("/admin/reports", headers=AUTH).json()["items"]
    return next((i for i in items if i["target_id"] == target), None)


def resolve(client, kind, target, status="done", action=None):
    body = {"kind": kind, "target_id": target, "status": status, "action": action}
    return client.put("/admin/reports", json=body, headers=AUTH)


def public(client, people):
    headers = signed(people())
    account = client.put("/account/public", json={"public": True}, headers=headers)
    assert account.status_code == 200, account.text
    return headers, account.json()["id"]


@needs_db
def test_guest_reports_a_wrong_place_and_admin_closes_it(site, people):  # noqa: F811
    place = first_cafe(site)
    url = f"/places/{place['id']}/reports"
    assert site.post(url, json={"reason": "spam"}).status_code == 422  # lý do của loại khác
    for reason, note in (("hours", ""), ("closed", "  Đóng từ tháng trước ")):
        body = {"reason": reason, "note": note}
        assert site.post(url, json=body).status_code == 202

    item = reported(site, place["id"])  # gửi lại thì ghi đè, vẫn là một báo cáo
    assert item["people"] == 1 and item["reasons"] == {"Quán đã đóng cửa": 1}
    assert item["notes"] == ["Đóng từ tháng trước"] and item["title"] == place["name"]

    assert resolve(site, "place", place["id"], "dismissed", "close_perm").status_code == 422
    assert resolve(site, "place", place["id"], action="remove_review").status_code == 422
    assert resolve(site, "place", place["id"], action="close_temp").status_code == 204
    assert reported(site, place["id"]) is None
    assert resolve(site, "place", place["id"]).status_code == 404
    log = site.get("/admin/actions", headers=AUTH).json()[0]
    assert log["action"] == "report_done" and log["detail"]["did"] == "close_temp"
    back = site.patch(f"/admin/places/{place['id']}", json={"status": "open"}, headers=AUTH)
    assert back.status_code == 200
    assert site.get("/admin/actions", headers=AUTH).json()[0]["action"] == "place_edit"


@needs_db
def test_reporting_a_review_hides_it_for_the_reporter_until_admin_decides(site, people):  # noqa: F811
    place = first_cafe(site)
    url = f"/places/{place['id']}/reviews"
    author, reader = signed(people()), signed(people())
    site.post(url, headers=author, data={"rating": 1, "text": "Mua follow ib mình"})
    review = waiting(site, place)
    approve(site, review)
    one = f"/reviews/{review['id']}/report"

    assert site.post(one, json={"reason": "spam"}).status_code == 401
    assert site.post(one, json={"reason": "spam"}, headers=author).status_code == 422
    assert site.get(url, headers=author).json()[0]["mine"] is True
    assert site.post(one, json={"reason": "spam"}, headers=reader).status_code == 202
    assert [r["id"] for r in site.get(url, headers=reader).json()] == []
    assert [r["id"] for r in site.get(url).json()] == [review["id"]]  # người khác vẫn thấy

    item = reported(site, review["id"])
    assert item["detail"] == "Mua follow ib mình" and item["place_name"] == place["name"]
    assert resolve(site, "review", review["id"], action="remove_review").status_code == 204
    assert site.get(url).json() == []
    assert site.get(f"{url}/mine", headers=author).json() is None  # được viết lại từ đầu


@needs_db
def test_blocking_cuts_both_directions(site, people):  # noqa: F811
    place = first_cafe(site)
    url = f"/places/{place['id']}/reviews"
    (ann, ann_id), (bob, bob_id) = public(site, people), public(site, people)
    site.post(url, headers=bob, data={"rating": 5})
    review = waiting(site, place)
    approve(site, review)
    assert site.put(f"/people/{bob_id}/follow", headers=ann).status_code == 204
    assert site.put(f"/people/{ann_id}/follow", headers=bob).status_code == 204

    assert site.put(f"/people/{ann_id}/block", headers=ann).status_code == 422
    assert site.put(f"/people/{bob_id}/block", headers=ann).status_code == 204
    assert [p["id"] for p in site.get("/blocks", headers=ann).json()] == [bob_id]
    assert site.get("/blocks", headers=bob).json() == []
    assert site.get(f"/people/{bob_id}", headers=ann).status_code == 404
    assert site.get(f"/people/{ann_id}", headers=bob).status_code == 404
    assert site.put(f"/people/{ann_id}/follow", headers=bob).status_code == 404
    assert site.get("/feed", headers=ann).json() == []
    assert site.get(url, headers=ann).json() == []  # đánh giá của người đã chặn
    assert site.get(url).json()[0]["author_id"] == bob_id
    for headers, other in ((ann, bob_id), (bob, ann_id)):
        assert other not in [p["id"] for p in site.get("/people", headers=headers).json()]
        around = site.get(f"/places/{place['id']}/people", headers=headers).json()["people"]
        assert other not in [p["id"] for p in around]

    assert site.delete(f"/people/{bob_id}/block", headers=ann).status_code == 204
    profile = site.get(f"/people/{bob_id}", headers=ann).json()
    assert profile["following"] is False  # bỏ chặn không tự theo dõi lại
    approve(site, review, "rejected")


@needs_db
def test_reporting_a_person_can_hide_their_profile(site, people):  # noqa: F811
    (ann, _), (_, bob_id) = public(site, people), public(site, people)
    one = f"/people/{bob_id}/report"
    assert site.post(one, json={"reason": "impersonation"}, headers=ann).status_code == 202
    assert reported(site, bob_id)["state"] == "public"
    assert resolve(site, "person", bob_id, action="make_private").status_code == 204
    assert site.get(f"/people/{bob_id}", headers=ann).status_code == 404
