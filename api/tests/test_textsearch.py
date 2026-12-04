import pytest

from app.services import textquery
from app.services.textquery import parse, price_tags, split_place


def test_plain_name_is_left_alone():
    for text in ("Highlands Coffee", "cong ca phe", "The Coffee House", "phở bò", "pho bo"):
        parsed = parse(text)
        assert (parsed.name, parsed.category, parsed.structured) == (text, None, False)


@pytest.mark.parametrize(
    ("text", "category", "tags", "name"),
    [
        ("cafe yên tĩnh", "cafe", ["yen_tinh"], ""),
        ("cafe lam viec co o dien", "cafe", ["nhieu_o_cam", "lam_viec"], ""),
        ("quán ăn chay", "restaurant", ["chay"], ""),
        ("quán nhậu vỉa hè", "restaurant", ["via_he", "nhau"], ""),
        ("chỗ ăn ấm cúng cho gia đình", "restaurant", ["gia_dinh", "am_cung"], ""),
        ("đi một mình ăn gì", "restaurant", ["nhom_1"], ""),
        ("nhà hàng hẹn hò", "restaurant", ["hen_ho"], ""),
        ("cafe hẹn hò", "cafe", ["di_date"], ""),
    ],
)
def test_criteria(text, category, tags, name):
    parsed = parse(text)
    assert (parsed.category, parsed.tags, parsed.name) == (category, tags, name)


def test_marked_words_must_keep_their_marks():
    assert parse("cơm cháy").structured is False  # cháy không phải chay
    assert split_place("phở bò") == []  # phở không phải phố


def test_price_and_hours():
    parsed = parse("quán ăn dưới 100k")
    assert (parsed.category, parsed.price, parsed.name) == ("restaurant", (100, True), "")
    assert price_tags("restaurant", 100, True) == ["nguoi_duoi_50k", "nguoi_50_100k"]
    parsed = parse("lẩu 200k một người")
    assert (parsed.name, parsed.price) == ("lẩu", (200, False))
    assert price_tags("cafe", 30, True) == ["ly_duoi_30k"]
    assert parse("cafe mở 24h").hours == "always"
    assert parse("quán mở cửa sau 22h").hours == "late"
    assert parse("quán ăn sáng sớm").hours == "early"


def test_here_and_place_readings():
    parsed = parse("bún chả gần đây")
    assert (parsed.name, parsed.here) == ("bún chả", True)
    assert ("phở", "Đại học Quốc gia", False) in split_place("phở gần Đại học Quốc gia")
    readings = split_place("quán ăn trên đường Xuân Thủy")
    assert readings[0] == ("quán ăn", "Xuân Thủy", True)
    parsed = parse("quán ăn trên đường Xuân Thủy", readings[0])
    assert (parsed.category, parsed.name, parsed.place) == ("restaurant", "", "Xuân Thủy")


def test_unused_criterion_stays_in_the_name():
    # Quán ăn không có tag "yên tĩnh" riêng cho loại này thì không bịa ra bộ lọc.
    assert "rooftop" in textquery.parse("nhà hàng rooftop").name
