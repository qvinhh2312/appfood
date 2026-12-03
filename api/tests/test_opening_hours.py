from datetime import UTC, date, datetime

import pytest

from app.services.opening_hours import (
    VN_TZ,
    WEEK_MINUTES,
    arrival_minute,
    parse_opening_hours,
    week_minute,
)

DAY = 1440


def is_open(raw, day, hour, minute=0):
    t = day * DAY + hour * 60 + minute
    return any(s <= t < e for s, e in parse_opening_hours(raw))


def test_always_open():
    assert parse_opening_hours("24/7") == [(0, WEEK_MINUTES)]


def test_every_day():
    assert is_open("07:00-22:00", 3, 7)
    assert not is_open("07:00-22:00", 3, 22)


def test_day_ranges_and_override():
    raw = "Mo-Su 08:00-22:00; Tu off; Sa,Su 09:00-23:00"
    assert is_open(raw, 0, 8)
    assert not is_open(raw, 1, 12)
    assert not is_open(raw, 5, 8)
    assert is_open(raw, 6, 22, 30)


def test_split_shifts():
    raw = "10:00-14:00, 17:00-21:00"
    assert is_open(raw, 0, 11)
    assert not is_open(raw, 0, 15)


def test_overnight_wraps_into_monday():
    raw = "Su 18:00-02:00"
    assert is_open(raw, 6, 23)
    assert is_open(raw, 0, 1)
    assert not is_open(raw, 1, 1)


def test_public_holiday_rule_is_ignored():
    assert is_open("08:00-17:00; PH off", 2, 9)


@pytest.mark.parametrize(
    "raw",
    [None, "", "sunrise-sunset", "Apr-Sep 08:00-20:00", "08:00+", "PH off", "25:00-26:00"],
)
def test_unsupported_is_unknown(raw):
    assert parse_opening_hours(raw) is None


def test_week_minute_uses_vietnam_time():
    # 20:00 UTC Chủ nhật = 03:00 thứ Hai tại Việt Nam
    assert week_minute(datetime(2026, 12, 6, 20, 0, tzinfo=UTC)) == 180


def test_arrival_time_is_the_next_occurrence():
    monday_noon = datetime(2026, 12, 7, 5, 0, tzinfo=UTC)  # 12:00 thứ Hai tại Việt Nam
    assert arrival_minute(None, monday_noon) == 12 * 60
    assert arrival_minute("19:00", monday_noon) == 19 * 60
    assert arrival_minute("11:30", monday_noon) == 11 * 60 + 30
    assert arrival_minute("07:00", monday_noon) == DAY + 7 * 60


def test_arrival_on_a_given_day():
    now = datetime(2026, 12, 3, 22, 0, tzinfo=VN_TZ)  # thứ Năm
    friday = date(2026, 12, 4)
    assert arrival_minute("15:00", now, friday) == 4 * 1440 + 15 * 60
    assert arrival_minute(None, now, friday) == 4 * 1440 + 22 * 60
