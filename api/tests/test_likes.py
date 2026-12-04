"""Thích, trả lời một phần câu hỏi và lượt "hữu ích"; database và Redis thật (RUN_DB_TESTS=1)."""

import os

import pytest
from conftest import signed
from test_chat import chat, claude, reply, text, tool  # noqa: F401
from test_reviews import first_cafe, site  # noqa: F401
from test_structured_reviews import approve, waiting

pytestmark = pytest.mark.skipif(not os.getenv("RUN_DB_TESTS"), reason="cần Postgres và Redis")


def test_helpful_reviews_come_first_and_stars_are_counted(site, people):  # noqa: F811
    place = first_cafe(site)
    url = f"/places/{place['id']}/reviews"
    ann, bob, cat = signed(people()), signed(people()), signed(people())
    ids = []
    for headers, rating, words in ((ann, 4.5, "ngắn"), (bob, 2, "viết dài hơn hẳn người kia")):
        assert (
            site.post(url, headers=headers, data={"rating": rating, "text": words}).status_code
            == 202
        )
        review = waiting(site, place)
        approve(site, review)
        ids.append(review["id"])
    shown = site.get(url).json()
    assert shown[0]["id"] == ids[1]  # chưa ai bấm: bài cụ thể hơn đứng trước

    vote = f"/reviews/{ids[0]}/helpful"
    assert site.put(vote).status_code == 401
    assert site.put(vote, headers=ann).status_code == 422  # bài của chính mình
    for _ in range(2):  # bấm hai lần vẫn là một lượt
        assert site.put(vote, headers=cat).status_code == 204
    shown = site.get(url, headers=cat).json()
    assert (shown[0]["id"], shown[0]["helpful"], shown[0]["helped"]) == (ids[0], 1, True)
    assert site.get(url).json()[0]["helped"] is False
    stars = site.get(f"/places/{place['id']}/profile").json()["stars"]
    assert stars == [0, 1, 0, 0, 1]  # 2 sao; 4,5 sao tính lên 5
    assert site.delete(vote, headers=cat).status_code == 204
    assert site.get(url).json()[0]["helpful"] == 0
    for review in ids:
        site.delete(f"/reviews/{review}/helpful", headers=cat)


def test_partial_answers_force_a_search(client, claude):  # noqa: F811
    claude.replies = [
        reply(tool("search_places", {"category": "cafe"})),
        reply(text("Thử [[P1]] nha.")),
    ]
    events = chat(client, claude, "Thích yên tĩnh không? Có", answering=True, partial=True)
    assert any(e["type"] == "places" for e in events)
    assert claude.requests[0]["tool_choice"] == {"type": "tool", "name": "search_places"}
    assert "tool_choice" not in claude.requests[1]  # lượt sau được nói tự do
    sent = str(claude.requests[0]["messages"])
    assert "mới một phần" in sent


def test_full_answers_must_do_something_on_screen(client, claude):  # noqa: F811
    claude.replies = [reply(tool("search_places", {"category": "cafe"})), reply(text("Đây nha."))]
    chat(client, claude, "Đi mấy người? 2", answering=True)
    assert claude.requests[0]["tool_choice"] == {"type": "any"}
