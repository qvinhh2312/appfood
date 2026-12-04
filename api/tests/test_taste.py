"""Độ hợp gu."""

import os
import uuid

import pytest
from conftest import LAT, LNG, signed
from test_reports import public
from test_reviews import site  # noqa: F401
from test_structured_reviews import approve, waiting

from app.config import settings
from app.services import taste

needs_db = pytest.mark.skipif(not os.getenv("RUN_DB_TESTS"), reason="cần Postgres và Redis")


def test_match_needs_three_shared_places_and_weighs_ticks():
    a, b, c = (uuid.uuid4() for _ in range(3))
    mine = {a: (5.0, {"do_uong": True}), b: (4.0, {}), c: (2.0, {})}
    assert taste.match(mine, {a: mine[a], b: mine[b]}) is None
    assert taste.match(mine, mine).percent == 100
    # Cùng số sao nhưng tick ngược nhau thì quán đó chỉ còn một nửa.
    opposite = mine | {a: (5.0, {"do_uong": False})}
    assert taste.match(mine, opposite).percent == 83
    far = {a: (0.5, {}), b: (0.5, {}), c: (5.0, {})}
    assert taste.match(mine, far).percent == 19


def rate(client, headers, places, stars):
    for place, rating in zip(places, stars, strict=True):
        url = f"/places/{place['id']}/reviews"
        sent = client.post(url, headers=headers, data={"rating": rating})
        assert sent.status_code == 202, sent.text
        assert approve(client, waiting(client, place)).status_code == 200


@needs_db
def test_people_who_rate_alike_come_first(site, people, monkeypatch):  # noqa: F811
    # Ba người chấm từ cùng một mạng thử, nhiều hơn trần mỗi mạng mỗi ngày.
    monkeypatch.setattr(settings, "review_daily_limit", 100)
    found = site.get("/places/search", params={"lat": LAT, "lng": LNG, "radius_m": 1000})
    places = found.json()["places"][:3]
    me = signed(people())
    (twin, twin_id), (other, other_id) = public(site, people), public(site, people)
    rate(site, me, places[:2], [5, 4])
    rate(site, twin, places, [5, 4, 3])
    rate(site, other, places, [1, 1, 5])

    card = lambda found, who: next(p for p in found if p["id"] == who)  # noqa: E731
    early = site.get("/people", headers=me).json()
    assert card(early, twin_id)["taste"] is None  # mới chung hai quán
    assert site.get(f"/people/{twin_id}", headers=me).json()["taste"] is None

    rate(site, me, places[2:], [3])
    ranked = site.get("/people", headers=me).json()
    assert card(ranked, twin_id)["taste"] == {"percent": 100, "shared": 3}
    assert card(ranked, other_id)["taste"]["percent"] < 50
    ids = [p["id"] for p in ranked]
    assert ids.index(twin_id) < ids.index(other_id)
    assert site.get(f"/people/{twin_id}", headers=me).json()["taste"]["percent"] == 100
    assert site.get(f"/people/{twin_id}").json()["taste"] is None  # khách không có gu để so
    assert card(site.get("/people").json(), twin_id)["taste"] is None
