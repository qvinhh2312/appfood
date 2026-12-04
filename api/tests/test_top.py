"""Bảng xếp hạng và "người tick giống bạn"; phần API cần Postgres và Redis."""

import os
import uuid
from datetime import datetime, timedelta

import pytest
from conftest import LAT, LNG
from sqlalchemy import delete

from app.db import SessionLocal
from app.jobs.import_osm import save, to_row
from app.models import PlaceCount, Review
from app.services import limits, peers, top
from app.services.opening_hours import VN_TZ

needs_db = pytest.mark.skipif(not os.getenv("RUN_DB_TESTS"), reason="cần Postgres và Redis")


def test_percentage_needs_enough_similar_reviewers():
    two = peers.summarize([(5, ["rooftop"]), (2, ["rooftop"]), (5, ["pho"])], {"rooftop"})
    assert (two.count, two.good, two.percent, two.tags) == (2, 1, None, ["Rooftop"])
    three = peers.summarize([(5, ["rooftop"])] * 3 + [(1, ["rooftop"])], {"rooftop"})
    assert (three.count, three.percent) == (4, 75)


def test_photobooth_is_recognised_by_name():
    element = {"type": "node", "id": 1, "lat": 21.0, "lon": 105.8}
    row = to_row({**element, "tags": {"shop": "photo", "name": "Photoism"}})
    assert row["category"] == "photobooth"
    assert to_row({**element, "tags": {"shop": "photo", "name": "Ảnh viện"}}) is None


@needs_db
def test_hits_are_counted_once_per_network_and_ranked_by_group(client, monkeypatch):
    monkeypatch.setattr(limits, "_SECRET", uuid.uuid4().bytes)
    booth = {"type": "test", "id": 9001, "lat": LAT, "lon": LNG}
    row = to_row({**booth, "tags": {"amenity": "photo_booth", "name": "Booth Thử"}})
    row["source"] = "test"
    client.portal.call(save, [row])
    found = client.get("/places/search", params={"lat": LAT, "lng": LNG, "radius_m": 1000})
    place = next(p for p in found.json()["places"] if p["name"] == "Booth Thử")

    url = f"/places/{place['id']}/hit"
    quiet = client.get("/top", params={"group": "photobooth"}).json()
    assert quiet["min_score"] == top.MIN_SCORE == 5
    monkeypatch.setattr(top, "MIN_SCORE", 1)  # bài này đếm vài lượt lẻ
    for kind in ("view", "view", "directions"):
        assert client.post(url, json={"kind": kind}).status_code == 204
    entries = client.get("/top", params={"group": "photobooth"}).json()["entries"]
    mine = next(e for e in entries if e["place"]["id"] == place["id"])
    assert (mine["views"], mine["directions"], mine["score"]) == (1, 1, 3)
    cafes = client.get("/top", params={"group": "cafe"}).json()["entries"]
    assert place["id"] not in [e["place"]["id"] for e in cafes]
    assert client.post(f"/places/{uuid.uuid4()}/hit", json={"kind": "view"}).status_code == 404


@needs_db
def test_search_reports_how_similar_reviewers_rated(client):
    found = client.get("/places/search", params={"lat": LAT, "lng": LNG, "radius_m": 1000})
    place = next(p for p in found.json()["places"] if p["name"] == "Cà phê Mở")

    async def add():
        async with SessionLocal() as session:
            session.add_all(
                Review(
                    place_id=uuid.UUID(place["id"]),
                    rating=stars,
                    tags=["rooftop"],
                    photos=[],
                    status="approved",
                    author_hash=f"thu-{n}",
                )
                for n, stars in enumerate((5, 4, 2))
            )
            await session.commit()

    async def remove():
        async with SessionLocal() as session:
            await session.execute(delete(Review).where(Review.author_hash.like("thu-%")))
            await session.commit()

    client.portal.call(add)
    try:
        criteria = {"category": "cafe", "required": [], "preferred": ["rooftop"], "excluded": []}
        body = {"area": {"lat": LAT, "lng": LNG, "radius_m": 1000}, "criteria": criteria}
        matches = client.post("/search/criteria", json=body).json()["matches"]
        mine = next(m for m in matches if m["place"]["id"] == place["id"])
        assert mine["peers"] == {"count": 3, "good": 2, "percent": 67, "tags": ["Rooftop"]}
    finally:
        client.portal.call(remove)


@needs_db
def test_ranking_can_be_limited_by_period_and_area(client):
    found = client.get("/places/search", params={"lat": LAT, "lng": LNG, "radius_m": 10_000})
    place = next(p for p in found.json()["places"] if p["name"] == "Cà phê Xa")
    today = datetime.now(VN_TZ).date()

    async def add():
        async with SessionLocal() as session:
            session.add(
                PlaceCount(place_id=uuid.UUID(place["id"]), day=today - timedelta(days=10), views=5)
            )
            await session.commit()

    async def remove():
        async with SessionLocal() as session:
            await session.execute(
                delete(PlaceCount).where(PlaceCount.place_id == uuid.UUID(place["id"]))
            )
            await session.commit()

    def ids(**params):
        entries = client.get("/top", params={"group": "cafe", **params}).json()["entries"]
        return [e["place"]["id"] for e in entries]

    client.portal.call(add)
    try:
        here = {"lat": LAT, "lng": LNG}
        assert place["id"] in ids(period="month", **here, radius_m=10_000)
        assert place["id"] not in ids(period="week", **here, radius_m=10_000)
        assert place["id"] in ids(period="all", **here, radius_m=10_000)
        assert place["id"] not in ids(period="month", **here, radius_m=1000)  # cách hơn 5 km
        assert client.get("/top", params={"lat": LAT}).status_code == 422
    finally:
        client.portal.call(remove)


@needs_db
def test_honoured_places_need_good_reviews_from_several_people(client):
    found = client.get("/places/search", params={"lat": LAT, "lng": LNG, "radius_m": 1000})
    by_name = {p["name"]: p["id"] for p in found.json()["places"]}
    loved, too_few = by_name["Cà phê Mở"], by_name["Quán Không Rõ"]

    async def add():
        async with SessionLocal() as session:
            for place, authors in ((loved, ("a", "b", "c")), (too_few, ("d", "e"))):
                session.add_all(
                    Review(
                        place_id=uuid.UUID(place),
                        rating=5,
                        tags=[],
                        photos=[],
                        status="approved",
                        author_hash=f"vinh-{author}",
                    )
                    for author in authors
                )
            await session.commit()

    async def remove():
        async with SessionLocal() as session:
            await session.execute(delete(Review).where(Review.author_hash.like("vinh-%")))
            await session.commit()

    client.portal.call(add)
    try:
        body = client.get("/top/best", params={"lat": LAT, "lng": LNG, "radius_m": 1000}).json()
        got = {e["place"]["id"]: e for e in body["entries"]}
        assert (got[loved]["good"], got[loved]["average"]) == (3, 5.0)
        assert too_few not in got  # hai người chấm cao chưa đủ
    finally:
        client.portal.call(remove)
