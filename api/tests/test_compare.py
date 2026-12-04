"""So sánh vài quán cạnh nhau."""

import os
import uuid

import pytest
from conftest import LAT, LNG, signed
from test_reviews import site  # noqa: F401
from test_structured_reviews import approve, waiting

needs_db = pytest.mark.skipif(not os.getenv("RUN_DB_TESTS"), reason="cần Postgres và Redis")


@needs_db
def test_places_come_back_in_the_picked_order_with_only_real_numbers(site, people):  # noqa: F811
    found = site.get("/places/search", params={"lat": LAT, "lng": LNG, "radius_m": 1000})
    first, second = found.json()["places"][:2]
    cafe = first if first["category"] == "cafe" else second
    criteria = site.get("/review-criteria", params={"category": cafe["category"]}).json()
    code = criteria["criteria"][0]["code"]
    sent = site.post(
        f"/places/{cafe['id']}/reviews",
        headers=signed(people()),
        data={"rating": 4, "criteria": f"{code}:good"},
    )
    assert sent.status_code == 202, sent.text
    assert approve(site, waiting(site, cafe)).status_code == 200

    ids = [second["id"], first["id"]]
    compared = site.post("/compare", json={"place_ids": ids})
    assert compared.status_code == 200, compared.text
    body = compared.json()
    assert [item["place"]["id"] for item in body["places"]] == ids
    by_id = {item["place"]["id"]: item for item in body["places"]}
    rated = by_id[cafe["id"]]
    assert rated["place"]["review_count"] == 1 and rated["profile"]["reviews"] == 1
    assert [(c["code"], c["good"], c["bad"]) for c in rated["profile"]["criteria"]] == [
        (code, 1, 0)
    ]
    blank = next(item for key, item in by_id.items() if key != cafe["id"])
    assert blank["place"]["rating"] is None and blank["profile"]["criteria"] == []
    # Chỉ liệt kê tiêu chí đã có người chấm.
    assert [c["code"] for c in body["criteria"]] == [code]


@needs_db
def test_two_or_three_different_known_places(site):  # noqa: F811
    found = site.get("/places/search", params={"lat": LAT, "lng": LNG, "radius_m": 1000})
    one = found.json()["places"][0]["id"]
    ask = lambda ids: site.post("/compare", json={"place_ids": ids}).status_code  # noqa: E731
    assert ask([one]) == 422
    assert ask([one, one]) == 422
    assert ask([str(uuid.uuid4()) for _ in range(4)]) == 422
    assert ask([one, str(uuid.uuid4())]) == 404
