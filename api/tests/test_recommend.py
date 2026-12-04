"""Gợi ý lai theo gu: phần tính chạy không cần gì; phần API cần Postgres và Redis."""

import os
import uuid

import pytest
from conftest import LAT, LNG
from sqlalchemy import delete

from app.db import SessionLocal
from app.models import Interaction, PlaceAttribute
from app.services import limits, recommend

needs_db = pytest.mark.skipif(not os.getenv("RUN_DB_TESTS"), reason="cần Postgres và Redis")


def test_preference_follows_the_strongest_signal():
    assert recommend.preference([("view", None)]) == 0  # một lần chạm chưa phải sở thích
    assert recommend.preference([("view", None), ("directions", None)]) == 3
    assert recommend.preference([("view", None), ("save", None)]) == 5
    assert recommend.preference([("save", None), ("rated", 1)]) < 0
    assert recommend.preference([("save", None), ("hide", None)]) == recommend.HIDDEN


def test_content_score_rewards_shared_traits_and_names_them():
    profile = recommend.build_profile(
        [(5, {"rooftop": 1.0, "yen_tinh": 1.0}), (-4, {"nhac_to": 1.0})]
    )
    close, shared = recommend.content_score(profile, {"rooftop": 1.0, "yen_tinh": 0.5})
    far, none = recommend.content_score(profile, {"nhac_to": 1.0})
    assert close > 0.5 and shared == ["rooftop", "yen_tinh"]
    assert (far, none) == (0.0, [])


def test_community_speaks_only_with_enough_different_people():
    mine, other, third = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    people = {"a": "net1", "b": "net2", "c": "net3"}
    fans = {mine: people, other: people, third: {"a": "net1", "b": "net2"}}
    found = recommend.community_scores({mine: 5.0}, fans, [other, third, mine])
    assert found == {other: pytest.approx(1.0)}
    # Ba mã máy nhưng cùng một mạng thì không được tính.
    one_net = {u: "net1" for u in people}
    assert recommend.community_scores({mine: 5.0}, {mine: one_net, other: one_net}, [other]) == {}


@pytest.fixture
def devices(client, monkeypatch):
    monkeypatch.setattr(limits, "_SECRET", uuid.uuid4().bytes)
    made = [str(uuid.uuid4()) for _ in range(4)]
    yield client, made

    async def remove():
        async with SessionLocal() as session:
            users = [recommend.user_hash(uuid.UUID(d)) for d in made]
            await session.execute(delete(Interaction).where(Interaction.user_hash.in_(users)))
            await session.commit()

    client.portal.call(remove)


def cafes(client):
    found = client.get("/places/search", params={"lat": LAT, "lng": LNG, "radius_m": 1000})
    return {p["name"]: p["id"] for p in found.json()["places"] if p["category"] == "cafe"}


def tag(client, place_id, tags):
    async def save():
        async with SessionLocal() as session:
            for key in tags:
                session.add(PlaceAttribute(place_id=uuid.UUID(place_id), key=key, source="manual"))
            await session.commit()

    client.portal.call(save)


def send(client, device, place_id, kind="save", **extra):
    body = {"device": device, "place_id": place_id, "kind": kind, **extra}
    response = client.post("/me/events", json=body)
    assert response.status_code == 204, response.text


@needs_db
def test_saved_places_shape_suggestions_and_can_be_forgotten(devices):
    client, (me, *_) = devices
    ids = cafes(client)
    first, second = ids["Cà phê Mở"], ids["Quán Không Rõ"]
    tag(client, first, ["rooftop"])
    tag(client, second, ["rooftop"])
    ask = {"device": me, "area": {"lat": LAT, "lng": LNG, "radius_m": 1000}}
    assert client.post("/me/suggest", json=ask).json() == {
        "matches": [],
        "known": 0,
        "community": False,
    }

    send(client, me, first)
    result = client.post("/me/suggest", json=ask).json()
    assert [m["place"]["name"] for m in result["matches"]] == ["Quán Không Rõ"]
    assert result["matches"][0]["because"][0].startswith("Giống quán bạn thích")
    assert "content" in {p["key"] for p in result["matches"][0]["breakdown"]}
    profile = client.post("/me/profile", json={"device": me}).json()
    assert [p["name"] for p in profile["saved"]] == ["Cà phê Mở"] and profile["likes"]

    send(client, me, second, "hide")
    assert client.post("/me/suggest", json=ask).json()["matches"] == []
    criteria = {"category": "cafe", "required": [], "preferred": [], "excluded": []}
    body = {"area": ask["area"], "criteria": criteria, "device": me}
    searched = client.post("/search/criteria", json=body).json()
    assert "Quán Không Rõ" not in [m["place"]["name"] for m in searched["matches"]]
    assert any("không thích" in note for note in searched["notes"])
    # Tắt gợi ý theo gu thì vẫn không đưa quán đã bấm không thích, và không nói "giống quán thích".
    plain = client.post("/search/criteria", json={**body, "personal": False}).json()
    names = [m["place"]["name"] for m in plain["matches"]]
    assert "Quán Không Rõ" not in names and not any(m["because"] for m in plain["matches"])

    assert client.post("/me/forget", json={"device": me}).status_code == 204
    assert client.post("/me/profile", json={"device": me}).json()["known"] == 0


@needs_db
def test_event_input_is_checked(devices):
    client, (me, *_) = devices
    place = cafes(client)["Cà phê Mở"]
    body = {"device": me, "place_id": place, "kind": "rated"}
    assert client.post("/me/events", json=body).status_code == 422
    body = {"device": me, "place_id": str(uuid.uuid4()), "kind": "view"}
    assert client.post("/me/events", json=body).status_code == 404
