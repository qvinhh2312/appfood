"""Bộ tiêu chí đánh giá v1."""

import os

import pytest

from app.tags import allowed_tags

needs_db = pytest.mark.skipif(not os.getenv("RUN_DB_TESTS"), reason="cần Postgres và Redis")


@needs_db
@pytest.mark.parametrize("category, count", [("restaurant", 10), ("cafe", 12)])
def test_each_kind_has_its_own_criteria(client, category, count):
    found = client.get("/review-criteria", params={"category": category}).json()
    codes = [c["code"] for c in found["criteria"]]
    assert found["version"] == 1
    assert len(codes) == len(set(codes)) == count
    assert [c["key"] for c in found["choices"]] == ["good", "bad", "skip"]


@needs_db
def test_work_criteria_are_only_for_cafes_and_other_kinds_have_none(client):
    eating = client.get("/review-criteria", params={"category": "restaurant"}).json()
    assert not {"wifi", "power_outlet", "work_desk"} & {c["code"] for c in eating["criteria"]}
    assert client.get("/review-criteria", params={"category": "fuel"}).status_code == 422


@needs_db
def test_linked_tags_exist(client):
    from sqlalchemy import select

    from app.db import SessionLocal
    from app.models import ReviewCriterion

    async def linked():
        async with SessionLocal() as session:
            return list(await session.scalars(select(ReviewCriterion)))

    for row in client.portal.call(linked):
        assert row.tag is None or row.tag in allowed_tags(row.category), (row.category, row.tag)
