from app.services.landmarks import match_landmark
from app.services.opening_hours import leave_minute
from app.services.ranking import tag_confidence


def test_landmark_names_with_or_without_accents():
    assert match_landmark("ngay ho guom").label == "Hồ Gươm"
    assert match_landmark("gần Hồ Hoàn Kiếm").label == "Hồ Gươm"
    assert match_landmark("quận Hoàn Kiếm").label == "Quận Hoàn Kiếm"
    assert match_landmark("một chỗ lạ hoắc") is None


def test_leave_minute_wraps_past_midnight():
    assert leave_minute(19 * 60, "22:00") == 22 * 60 - 1
    assert leave_minute(23 * 60, "01:00") == 1440 + 60 - 1


def test_rooftop_in_name_is_a_guess():
    assert tag_confidence("cafe", "Mộc Rooftop Cafe", [], [])["rooftop"] < 1
