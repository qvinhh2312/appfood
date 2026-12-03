"""Đổi chuỗi `opening_hours` của OSM thành các khoảng phút trong tuần.

Chỉ hỗ trợ phần cú pháp phổ biến. Gặp cú pháp lạ thì trả None ("không rõ"),
vì đoán sai giờ mở cửa tệ hơn là không biết.
"""

import re
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy.dialects.postgresql import Range
from sqlalchemy.dialects.postgresql.ranges import MultiRange

VN_TZ = ZoneInfo("Asia/Ho_Chi_Minh")
DAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"]
DAY_MINUTES = 24 * 60
WEEK_MINUTES = 7 * DAY_MINUTES

_DAY = r"(?:Mo|Tu|We|Th|Fr|Sa|Su|PH)"
_DAY_SPEC = re.compile(rf"^({_DAY}(?:\s*[-,]\s*{_DAY})*):?\s*(.*)$")
_TIME_RANGE = re.compile(r"^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$")


def _parse_days(spec: str) -> list[int] | None:
    days: list[int] = []
    for part in spec.replace(" ", "").split(","):
        if part == "PH":  # chưa có lịch ngày lễ
            continue
        ends = part.split("-")
        if len(ends) > 2 or any(e not in DAYS for e in ends):
            return None
        start, end = DAYS.index(ends[0]), DAYS.index(ends[-1])
        days.extend((start + i) % 7 for i in range((end - start) % 7 + 1))
    return days


def _parse_times(spec: str) -> list[tuple[int, int]] | None:
    ranges = []
    for part in spec.split(","):
        match = _TIME_RANGE.match(part.strip())
        if not match:
            return None
        h1, m1, h2, m2 = map(int, match.groups())
        if m1 > 59 or m2 > 59 or h1 > 23 or h2 > 48:
            return None
        start, end = h1 * 60 + m1, h2 * 60 + m2
        if end <= start:  # qua nửa đêm
            end += DAY_MINUTES
        if end - start > DAY_MINUTES:
            return None
        ranges.append((start, end))
    return ranges


def _merge(intervals: list[tuple[int, int]]) -> list[tuple[int, int]]:
    merged: list[tuple[int, int]] = []
    for start, end in sorted(intervals):
        if merged and start <= merged[-1][1]:
            merged[-1] = (merged[-1][0], max(merged[-1][1], end))
        else:
            merged.append((start, end))
    return merged


def parse_opening_hours(raw: str | None) -> list[tuple[int, int]] | None:
    """Trả về các khoảng [start, end) theo phút trong tuần, [] nếu luôn đóng, None nếu không rõ."""
    if not raw or not raw.strip():
        return None
    raw = raw.strip()
    if raw == "24/7":
        return [(0, WEEK_MINUTES)]

    week: dict[int, list[tuple[int, int]]] = {}
    understood = False
    for rule in raw.split(";"):
        rule = rule.strip()
        if not rule:
            continue
        match = _DAY_SPEC.match(rule)
        if match:
            days, times = _parse_days(match.group(1)), match.group(2).strip()
        else:
            days, times = list(range(7)), rule
        if days is None:
            return None
        if not days:  # quy tắc chỉ cho ngày lễ
            continue
        if times in ("off", "closed"):
            ranges: list[tuple[int, int]] | None = []
        elif times == "24/7":
            ranges = [(0, DAY_MINUTES)]
        else:
            ranges = _parse_times(times)
        if ranges is None:
            return None
        understood = True
        for day in days:  # quy tắc sau ghi đè quy tắc trước
            week[day] = ranges

    if not understood:
        return None
    intervals = []
    for day, ranges in week.items():
        for start, end in ranges:
            start += day * DAY_MINUTES
            end += day * DAY_MINUTES
            if end > WEEK_MINUTES:  # đêm Chủ nhật tràn sang thứ Hai
                intervals.append((0, end - WEEK_MINUTES))
                end = WEEK_MINUTES
            intervals.append((start, end))
    return _merge(intervals)


def to_multirange(intervals: list[tuple[int, int]] | None) -> MultiRange | None:
    return None if intervals is None else MultiRange([Range(s, e) for s, e in intervals])


def week_minute(now: datetime | None = None) -> int:
    local = (now or datetime.now(VN_TZ)).astimezone(VN_TZ)
    return local.weekday() * DAY_MINUTES + local.hour * 60 + local.minute


def arrival_minute(
    arrive_at: str | None, now: datetime | None = None, day: date | None = None
) -> int:
    """Phút trong tuần của lúc đến.

    Không nói ngày thì lấy lần "HH:MM" sắp tới; giờ vừa qua chưa tới 1 tiếng vẫn tính hôm nay.
    """
    local = (now or datetime.now(VN_TZ)).astimezone(VN_TZ)
    if day is not None:
        hour, minute = map(int, arrive_at.split(":")) if arrive_at else (local.hour, local.minute)
        return day.weekday() * DAY_MINUTES + hour * 60 + minute
    if arrive_at is None:
        return week_minute(local)
    hour, minute = map(int, arrive_at.split(":"))
    target = local.replace(hour=hour, minute=minute)
    if target < local - timedelta(hours=1):
        target += timedelta(days=1)
    return week_minute(target)


def leave_minute(arrive: int, leave_at: str) -> int:
    """Phút trong tuần ngay trước giờ về; giờ về nhỏ hơn giờ đến nghĩa là qua đêm."""
    hours, minutes = map(int, leave_at.split(":"))
    stay = (hours * 60 + minutes - arrive % 1440) % 1440
    return (arrive + max(stay - 1, 0)) % 10080
