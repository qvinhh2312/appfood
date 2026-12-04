"""Tài khoản, hồ sơ đi vào trợ lý, lịch sử và ghi chú. Cần Postgres và Redis (RUN_DB_TESTS=1)."""

import os
import uuid

import pytest
from conftest import LAT, LNG, PASSWORD, YEAR, signed
from sqlalchemy import delete, select
from test_chat import AREA, claude, reply, text, tool  # noqa: F401  (claude là fixture)

from app.config import settings
from app.db import SessionLocal
from app.models import Interaction, Place, Review, User
from app.people import describe
from app.services import google, recommend

pytestmark = pytest.mark.skipif(not os.getenv("RUN_DB_TESTS"), reason="cần Postgres và Redis")


def a_place(client):
    async def load():
        async with SessionLocal() as session:
            return await session.scalar(select(Place.id).where(Place.name == "Cà phê Mở"))

    return str(client.portal.call(load))


def test_register_login_and_sessions(client, people):
    made = people(gender="nam", likes=["nhau", "do_an_ngon"])
    assert made.status_code == 201, made.text
    account = made.json()["account"]
    assert account["likes"] == ["do_an_ngon", "nhau"] and "scrypt" not in made.text
    headers = signed(made)
    assert client.get("/account/me", headers=headers).json()["email"] == account["email"]
    assert client.get("/account/me").status_code == 401

    wrong = client.post("/account/login", json={"email": account["email"], "password": "sai-sai-1"})
    assert wrong.status_code == 401
    ghost = client.post("/account/login", json={"email": "khong@co.vn", "password": "sai-sai-1"})
    assert ghost.json() == wrong.json()  # không lộ email nào đã đăng ký
    again = client.post(
        "/account/login", json={"email": account["email"].upper(), "password": PASSWORD}
    )
    assert again.status_code == 200

    # Đổi mật khẩu thì phiên cũ hết hiệu lực.
    changed = client.post(
        "/account/password",
        headers=headers,
        json={"current": PASSWORD, "new": "mat-khau-thu-2"},
    )
    assert changed.status_code == 200, changed.text
    assert client.get("/account/me", headers=headers).status_code == 401
    assert client.get("/account/me", headers=signed(again)).status_code == 401
    assert client.post("/account/logout", headers=signed(changed)).status_code == 204
    assert client.get("/account/me", headers=signed(changed)).status_code == 401


def test_register_refuses_children_duplicates_and_unknown_likes(client, people):
    assert people(birth_year=YEAR - 15).status_code == 422
    assert people(likes=["bay_dem"]).status_code == 422
    first = people()
    email = first.json()["account"]["email"]
    assert people(email=email).status_code == 409


def test_notes_and_saves_follow_the_account(client, people):
    device = str(uuid.uuid4())
    place = a_place(client)
    saved = {"device": device, "place_id": place, "kind": "save"}
    assert client.post("/me/events", json=saved).status_code == 204
    note = {"device": device, "place_id": place, "note": "  Bàn gần cửa sổ  "}
    assert client.post("/me/note", json=note).status_code == 204

    made = people(device=device)
    assert made.json()["account"]["device"] == device
    profile = client.post("/me/profile", json={"device": device}).json()
    assert [p["id"] for p in profile["saved"]] == [place]
    assert list(profile["saved_at"]) == [place]
    assert profile["notes"] == {place: "Bàn gần cửa sổ"} and profile["noted"] == []

    # Mã máy đã thuộc một tài khoản thì tài khoản khác không lấy được.
    assert people(device=device).json()["account"]["device"] != device

    client.post("/me/events", json=saved | {"on": False})
    only = client.post("/me/profile", json={"device": device}).json()
    assert [p["id"] for p in only["noted"]] == [place]
    client.post("/me/note", json=note | {"note": ""})
    assert client.post("/me/profile", json={"device": device}).json()["notes"] == {}


def test_profile_reaches_the_assistant_and_history_is_private(client, claude, people):  # noqa: F811
    mine = signed(people(gender="nam", likes=["nhau"], note="ghét <b>chụp ảnh</b>"))
    other = signed(people())
    claude.replies = [
        reply(tool("search_places", {"category": "cafe"})),
        reply(text("Bạn thử [[P1]] nhé.")),
    ]
    response = client.post(
        "/chat",
        headers=mine,
        json={"message": "tìm chỗ ngồi", "area": AREA | {"lat": LAT + 0.00001234}},
    )
    assert response.status_code == 200, response.text
    context = claude.requests[0]["messages"][0]["content"][0]["text"]
    assert "giới tính nam" in context and "Lai rai, đi nhậu" in context
    assert "18 đến 22 tuổi" in context and "<b>" not in context

    listed = client.get("/account/conversations", headers=mine).json()
    assert [c["title"] for c in listed] == ["tìm chỗ ngồi"]
    key = listed[0]["id"]
    claude.created.append(uuid.UUID(key))
    detail = client.get(f"/account/conversations/{key}", headers=mine).json()
    assert detail["resumable"] is True
    asked, answered = detail["items"]
    assert asked == {"from": "me", "text": "tìm chỗ ngồi"}
    assert answered["text"] == "Bạn thử Cà phê Mở nhé."
    assert answered["searches"][0]["area"] == {"lat": LAT, "lng": LNG, "radius_m": 1000}

    # Người khác và khách không đọc, không xoá, không hỏi tiếp được.
    assert client.get(f"/account/conversations/{key}", headers=other).status_code == 404
    assert client.delete(f"/account/conversations/{key}", headers=other).status_code == 404
    client.delete(f"/chat/{key}")
    client.delete(f"/chat/{key}", headers=other)
    claude.replies = [reply(text("Chào."))]
    fork = client.post(
        "/chat", headers=other, json={"message": "tiếp", "area": AREA, "conversation_id": key}
    )
    started = fork.text.split('"id": "')[1].split('"')[0]
    claude.created.append(uuid.UUID(started))
    assert started != key and len(claude.requests[-1]["messages"]) == 1
    assert len(client.get("/account/conversations", headers=mine).json()) == 1
    assert client.delete(f"/account/conversations/{key}", headers=mine).status_code == 204
    assert client.get("/account/conversations", headers=mine).json() == []


def test_guest_tells_about_self_without_account(client, claude):  # noqa: F811
    claude.replies = [reply(text("Được."))]
    response = client.post(
        "/chat",
        json={"message": "tối đi ăn", "area": AREA, "about": {"age": "15_17", "gender": "nu"}},
    )
    claude.created.append(uuid.UUID(response.text.split('"id": "')[1].split('"')[0]))
    context = claude.requests[0]["messages"][0]["content"][0]["text"]
    assert "15 đến 17 tuổi; giới tính nữ" in context


def test_delete_account_removes_everything(client, people):
    made = people()
    headers = signed(made)
    account = made.json()["account"]
    place = a_place(client)
    client.post("/me/events", json={"device": account["device"], "place_id": place, "kind": "save"})

    async def add_review():
        async with SessionLocal() as session:
            user = await session.scalar(select(User).where(User.email == account["email"]))
            session.add(
                Review(
                    place_id=uuid.UUID(place),
                    rating=5,
                    photos=[],
                    tags=[],
                    author_hash=uuid.uuid4().hex,
                    user_id=user.id,
                )
            )
            await session.commit()
            return user.id

    user_id = client.portal.call(add_review)
    mine = client.get("/account/reviews", headers=headers).json()
    assert [(r["rating"], r["status"], r["place_name"]) for r in mine] == [
        (5, "pending", "Cà phê Mở")
    ]
    wrong = client.post("/account/delete", headers=headers, json={"password": "sai-sai-1"})
    assert wrong.status_code == 403
    gone = client.post("/account/delete", headers=headers, json={"password": PASSWORD})
    assert gone.status_code == 204, gone.text

    async def left():
        async with SessionLocal() as session:
            reviews = await session.scalars(select(Review).where(Review.user_id == user_id))
            device = recommend.user_hash(uuid.UUID(account["device"]))
            saves = await session.scalars(
                select(Interaction).where(Interaction.user_hash == device)
            )
            return list(reviews), list(saves)

    assert client.portal.call(left) == ([], [])
    assert client.get("/account/me", headers=headers).status_code == 401


def test_stars_from_the_same_purpose_decide(client):
    """Quán được chấm cao vì chụp ảnh đẹp không đứng trên quán người đi học khen."""
    made = []

    async def add():
        async with SessionLocal() as session:
            ids = {
                name: await session.scalar(select(Place.id).where(Place.name == name))
                for name in ("Cà phê Mở", "Quán Không Rõ")
            }
            rows = [("Cà phê Mở", 5, "check_in")] * 12 + [("Cà phê Mở", 2, "ngoi_hoc")] * 3
            rows += [("Quán Không Rõ", 5, "ngoi_hoc")] * 3
            for name, stars, tag in rows:
                review = Review(
                    id=uuid.uuid4(),
                    place_id=ids[name],
                    rating=stars,
                    tags=[tag],
                    photos=[],
                    status="approved",
                    author_hash=uuid.uuid4().hex,
                )
                made.append(review.id)
                session.add(review)
            await session.commit()

    async def remove():
        async with SessionLocal() as session:
            await session.execute(delete(Review).where(Review.id.in_(made)))
            await session.commit()

    def search(preferred):
        criteria = {"category": "cafe", "required": [], "preferred": preferred, "excluded": []}
        return client.post("/search/criteria", json={"area": AREA, "criteria": criteria}).json()

    client.portal.call(add)
    try:
        studying = search(["ngoi_hoc"])["matches"]
        assert [m["place"]["name"] for m in studying] == ["Quán Không Rõ", "Cà phê Mở"]
        assert "quality" in [p["key"] for p in studying[0]["breakdown"]]
        # Không nói mục đích thì vẫn tính sao chung.
        general = search([])["matches"]
        assert "quality" in [p["key"] for p in general[0]["breakdown"]]
    finally:
        client.portal.call(remove)


def test_google_sign_in_creates_then_reuses_the_account(client, people, monkeypatch):
    email = f"{uuid.uuid4().hex}@example.com"
    people.made.append(email)
    claims = {"sub": uuid.uuid4().hex, "email": email, "name": "Bạn Google"}

    async def fake(credential):
        return claims

    monkeypatch.setattr(google, "verify", fake)
    monkeypatch.setattr(settings, "google_client_id", "thu")
    body = {"credential": "x" * 40}
    assert client.post("/account/google", json=body).status_code == 428  # cần năm sinh
    young = client.post("/account/google", json=body | {"birth_year": YEAR - 12})
    assert young.status_code == 422
    made = client.post("/account/google", json=body | {"birth_year": YEAR - 21})
    assert made.json()["account"]["has_password"] is False, made.text
    again = client.post("/account/google", json=body)
    assert again.json()["account"]["email"] == email
    # Không có mật khẩu thì xoá tài khoản phải đăng nhập Google lại.
    assert client.post("/account/delete", json={}, headers=signed(again)).status_code == 403
    assert client.post("/account/delete", json=body, headers=signed(again)).status_code == 204


def test_google_takes_over_an_unverified_password_account(client, people, monkeypatch):
    squatter = people()
    email = squatter.json()["account"]["email"]

    async def fake(credential):
        return {"sub": uuid.uuid4().hex, "email": email, "name": "Chủ thật"}

    monkeypatch.setattr(google, "verify", fake)
    monkeypatch.setattr(settings, "google_client_id", "thu")
    owner = client.post("/account/google", json={"credential": "x" * 40})
    assert owner.status_code == 200, owner.text
    assert client.get("/account/me", headers=signed(squatter)).status_code == 401
    login = client.post("/account/login", json={"email": email, "password": PASSWORD})
    assert login.status_code == 401


def test_needs_are_saved_and_described(client, people):
    prefs = {"budget": "50_100", "vehicle": "xe_may", "dishes": "phở <b>", "company": ["ban_be"]}
    made = people(prefs=prefs)
    assert made.json()["account"]["prefs"]["budget"] == "50_100", made.text
    line = describe(None, None, [], None, made.json()["account"]["prefs"])
    assert "50 đến 100 nghìn" in line and "xe máy" in line and "<" not in line


def test_branches_lists_every_place_with_the_name_nearest_first(client):
    found = client.get("/places/branches", params={"q": "ca phe", "lat": LAT, "lng": LNG}).json()
    near = [p["name"] for p in found if p["name"] in ("Cà phê Mở", "Cà phê Xa")]
    assert near == ["Cà phê Mở", "Cà phê Xa"]


def test_turning_personalization_off_stops_ranking_and_telling_the_assistant(
    client,
    people,
    claude,  # noqa: F811
):
    made = people(likes=["nhau"])
    headers, account = signed(made), made.json()["account"]
    place = a_place(client)
    for kind in ("view", "save"):
        body = {"device": account["device"], "place_id": place, "kind": kind}
        assert client.post("/me/events", json=body).status_code == 204
    known = lambda: client.post("/me/profile", json={"device": account["device"]}).json()  # noqa: E731
    assert known()["known"] == 1

    fields = ("name", "birth_year", "gender", "likes", "note", "prefs")
    profile = {key: account[key] for key in fields}
    profile["prefs"] = {"personal": False}
    saved = client.put("/account/me", headers=headers, json=profile)
    assert saved.status_code == 200, saved.text
    assert saved.json()["prefs"]["personal"] is False
    assert known()["known"] == 0
    assert [p["id"] for p in known()["saved"]] == [place]  # quán đã lưu vẫn còn
    claude.replies = [reply(text("Được."))]
    asked = client.post("/chat", headers=headers, json={"message": "đi đâu", "area": AREA})
    claude.created.append(uuid.UUID(asked.text.split('"id": "')[1].split('"')[0]))
    assert "Lai rai" not in claude.requests[-1]["messages"][0]["content"][0]["text"]


def test_clearing_history_keeps_what_was_marked(client, people):
    made = people()
    device = made.json()["account"]["device"]
    place = a_place(client)
    for kind in ("view", "directions", "save"):
        body = {"device": device, "place_id": place, "kind": kind}
        assert client.post("/me/events", json=body).status_code == 204
    note = {"device": device, "place_id": place, "note": "ngồi tầng 2"}
    assert client.post("/me/note", json=note).status_code == 204
    cleared = client.post("/me/forget", json={"device": device, "history_only": True})
    assert cleared.status_code == 204

    async def left():
        async with SessionLocal() as session:
            mine = Interaction.user_hash == recommend.user_hash(uuid.UUID(device))
            return list(await session.scalars(select(Interaction.kind).where(mine)))

    assert client.portal.call(left) == ["save"]
    assert client.post("/me/profile", json={"device": device}).json()["notes"]
