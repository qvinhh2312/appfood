from datetime import UTC, datetime, timedelta

import pytest

from app.schemas import MentionOut
from app.services import ranking, social
from app.services.mentions import recent_sources

VIDEO = "7106594312292453675"


@pytest.mark.parametrize(
    "url",
    [
        f"https://www.tiktok.com/@quan.ngon/video/{VIDEO}",
        f"http://tiktok.com/@quan.ngon/video/{VIDEO}/?is_from_webapp=1&_r=1",
        f"  https://m.tiktok.com/@quan.ngon/video/{VIDEO}  ",
    ],
)
def test_tiktok_links_are_normalised(url):
    link = social.parse(url)
    assert link.url == f"https://www.tiktok.com/@quan.ngon/video/{VIDEO}"
    assert link.author == "@quan.ngon"
    assert link.posted_at.date().isoformat() == "2022-06-07"


def test_short_and_facebook_links():
    assert social.parse("https://vt.tiktok.com/ZSabc123/").short
    assert social.parse("https://www.tiktok.com/t/ZTabc123/").url.endswith("/t/ZTabc123/")
    link = social.parse("https://m.facebook.com/permalink.php?story_fbid=1&id=2&mibextid=x")
    assert link.url == "https://www.facebook.com/permalink.php?story_fbid=1&id=2"
    assert social.parse("https://fb.watch/abc123/").platform == "facebook"


@pytest.mark.parametrize(
    "url",
    [
        "https://example.com/@a/video/7106594312292453675",
        "https://tiktok.com.evil.example/@a/video/7106594312292453675",
        "https://user@www.tiktok.com/@a/video/7106594312292453675",
        "https://www.tiktok.com:8080/@a/video/7106594312292453675",
        "javascript:alert(1)",
        "https://www.tiktok.com/@a",
        "https://www.facebook.com/",
        "https://[::1",
    ],
)
def test_other_links_are_refused(url):
    assert social.parse(url) is None


def mention(author, days_ago=1, purposes=("ngoi_hoc",)):
    return MentionOut(
        platform="tiktok",
        url=f"https://www.tiktok.com/@{author}/video/{days_ago}",
        author=author,
        purposes=list(purposes),
        posted_at=datetime.now(UTC) - timedelta(days=days_ago),
    )


def test_sources_count_people_not_posts():
    assert recent_sources([mention("a", 1), mention("a", 2), mention("b", 3)]) == 2
    assert recent_sources([mention("a", 40)]) == 0


def test_mentions_count_as_evidence_below_manual_tags():
    one = ranking.add_mentions("cafe", {}, [mention("a"), mention("a", 2)])
    many = ranking.add_mentions("cafe", {}, [mention(x) for x in "abcd"])
    assert one["ngoi_hoc"] < many["ngoi_hoc"] < ranking.MANUAL_CONFIDENCE
    manual = ranking.add_mentions("cafe", {"ngoi_hoc": 1.0}, [mention("a")])
    assert manual["ngoi_hoc"] == 1.0
    assert ranking.add_mentions("restaurant", {}, [mention("a")]) == {}
