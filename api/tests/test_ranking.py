from datetime import UTC, datetime, timedelta

from app.agent.refs import Refs, RefStream
from app.services.ranking import group_criteria, score, tag_confidence, trust


def test_guessed_tags_from_name_and_cuisine():
    tags = tag_confidence("restaurant", "Phở Gà - Pizza", ["korean"], ["cay"])
    assert tags == {"pho": 0.5, "pizza": 0.5, "mon_han": 0.6, "cay": 1.0}


def test_street_is_not_pho():
    assert tag_confidence("restaurant", "Quán Phố Cổ", [], []) == {}


def test_tags_of_other_category_are_ignored():
    assert tag_confidence("cafe", "Phở", ["pizza"], ["pho"]) == {}


def test_budget_choices_are_one_criterion():
    criteria = group_criteria("restaurant", ["nguoi_duoi_50k", "nguoi_50_100k", "cay"])
    assert [c.keys for c in criteria] == [("cay",), ("nguoi_duoi_50k", "nguoi_50_100k")]


def test_trust_decays_with_age():
    now = datetime(2026, 12, 1, tzinfo=UTC)
    assert trust(now, True, now) == 1.0
    assert trust(now - timedelta(days=730), True, now) == 0.5
    assert trust(None, True) > trust(None, False)


def test_score_is_renormalised_over_available_parts():
    assert score({"match": 1.0, "trust": 1.0, "near": 1.0}) == 1.0


def test_refs_are_replaced_even_when_split_across_chunks():
    refs = Refs()
    assert refs.add("id-1", "Quán A") == "P1"
    assert refs.add("id-1", "Quán A") == "P1"
    stream = RefStream(refs)
    chunks = ["Thử [", "[P", "1]", "] hoặc [[P9]] nhé [1]", " ["]
    assert "".join(stream.feed(c) for c in chunks) + stream.flush() == "Thử Quán A hoặc  nhé [1] ["
