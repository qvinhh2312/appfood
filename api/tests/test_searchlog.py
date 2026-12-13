"""Log lượt tìm, sự kiện trên kết quả và chỉ tiêu pilot."""

import os
import uuid

import pytest
from conftest import LAT, LNG
from sqlalchemy import select
from test_reviews import TOKEN, site  # noqa: F401

from app.config import settings
from app.db import SessionLocal
from app.models import SearchEvent, SearchImpression, SearchSession
from app.services import recommend

needs_db = pytest.mark.skipif(not os.getenv("RUN_DB_TESTS"), reason="cần Postgres và Redis")
AUTH = {"Authorization": f"Bearer {TOKEN}"}
AREA = {"lat": LAT, "lng": LNG, "radius_m": 1000}


@pytest.fixture(autouse=True)
def quota(monkeypatch):
    monkeypatch.setattr(settings, "event_daily_limit_total", 10**9)


def stored(client, search_id):
    async def read():
        async with SessionLocal() as session:
            found = await session.get(SearchSession, uuid.UUID(search_id))
            if found is None:
                return None
            places = await session.scalars(
                select(SearchImpression.place_id)
                .where(SearchImpression.session_id == found.id)
                .order_by(SearchImpression.position)
            )
            kinds = await session.scalars(
                select(SearchEvent.kind).where(SearchEvent.session_id == found.id)
            )
            return found, [str(p) for p in places], sorted(kinds)

    return client.portal.call(read)


def box(client, q, **extra):
    response = client.post("/search", json={"area": AREA, "q": q} | extra)
    assert response.status_code == 200, response.text
    return response.json()


@needs_db
def test_a_search_keeps_what_was_shown_and_what_was_touched(site):  # noqa: F811
    result = box(site, "cà phê")
    found, shown, kinds = stored(site, result["search_id"])
    assert shown == [p["id"] for p in result["places"]]
    assert (found.source, found.query, found.results) == ("box", "cà phê", result["total"])
    assert found.actor is None and found.took_ms >= 0 and kinds == []
    assert found.lat == round(LAT, 3)

    url = f"/search/{result['search_id']}/events"
    for _ in range(2):  # bấm hai lần chỉ tính một
        assert site.post(url, json={"place_id": shown[0], "kind": "open"}).status_code == 204
    assert stored(site, result["search_id"])[2] == ["open"]
    gone = f"/search/{uuid.uuid4()}/events"
    assert site.post(gone, json={"place_id": shown[0], "kind": "open"}).status_code == 404
    assert site.post(url, json={"place_id": shown[0], "kind": "mua"}).status_code == 422


@needs_db
def test_half_typed_searches_are_replaced_unless_used(site):  # noqa: F811
    first = box(site, "cà")
    second = box(site, "cà ph", replaces=first["search_id"])
    assert stored(site, first["search_id"]) is None
    place = second["places"][0]["id"]
    site.post(f"/search/{second['search_id']}/events", json={"place_id": place, "kind": "open"})
    box(site, "cà phê", replaces=second["search_id"])
    assert stored(site, second["search_id"]) is not None  # đã chạm thì là một lượt tìm thật


@needs_db
def test_the_person_is_kept_only_with_consent_and_forgotten_on_request(site):  # noqa: F811
    device = str(uuid.uuid4())
    result = box(site, "cà phê", device=device)
    assert stored(site, result["search_id"])[0].actor == recommend.user_hash(uuid.UUID(device))
    assert site.post("/me/forget", json={"device": device}).status_code == 204
    assert stored(site, result["search_id"]) is None


@needs_db
def test_ticked_searches_are_logged_and_metrics_count_them(site):  # noqa: F811
    def values():
        found = site.get("/admin/metrics?days=1", headers=AUTH).json()
        return {m["key"]: m for m in found}

    assert site.get("/admin/metrics").status_code == 401
    before = values()
    ticked = site.post(
        "/search/criteria", json={"area": AREA, "criteria": {"category": "cafe"}}
    ).json()
    found, shown, _ = stored(site, ticked["search_id"])
    assert found.source == "criteria" and found.filters == {"category": "cafe"}
    assert shown == [m["place"]["id"] for m in ticked["matches"]]
    box(site, "khong-co-quan-nao-ten-nhu-the-nay")

    after = values()
    assert list(after) == ["places", "success", "p95", "empty", "return", "social"]
    count = lambda m: int(m["detail"].split(" trên ")[1].split()[0])  # noqa: E731
    assert count(after["empty"]) == count(before["empty"]) + 2
    assert after["p95"]["value"] is not None and after["p95"]["at_most"]
    assert after["places"]["target"] == 60


@needs_db
def test_metrics_skip_searches_before_the_pilot_starts(site, monkeypatch):  # noqa: F811
    box(site, "khong-co-quan-nao-ten-nhu-the-nay")
    total = lambda: int(  # noqa: E731
        next(
            m for m in site.get("/admin/metrics?days=1", headers=AUTH).json() if m["key"] == "empty"
        )["detail"]
        .split(" trên ")[1]
        .split()[0]
    )
    assert total() >= 1
    monkeypatch.setattr(settings, "pilot_starts_on", "2999-01-01")
    assert total() == 0
