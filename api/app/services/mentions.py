"""Đếm lượt gợi ý. Đếm theo người đăng, nên một kênh đăng nhiều bài chỉ tính một."""

from collections.abc import Iterable
from datetime import UTC, datetime, timedelta

from app.schemas import MentionOut

RECENT = timedelta(days=30)


def _who(mention: MentionOut) -> str:
    return (mention.author or mention.url).lower()


def sources(mentions: Iterable[MentionOut]) -> int:
    return len({_who(m) for m in mentions})


def recent_sources(mentions: Iterable[MentionOut], now: datetime | None = None) -> int:
    since = (now or datetime.now(UTC)) - RECENT
    # Bài web do job tìm được không rõ ngày đăng, nên không tính là "đang được nhắc".
    return sources(m for m in mentions if m.platform != "web" and m.posted_at >= since)


def sources_for(mentions: list[MentionOut], keys: Iterable[str]) -> int:
    wanted = set(keys)
    return sources(m for m in mentions if wanted.intersection(m.purposes))
