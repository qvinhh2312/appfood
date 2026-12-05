from datetime import date

from app.jobs.import_overture import origin_of
from app.services.autocheck import Match, Signals, address_street, judge, name_flags, street_key

KNOWN = {
    "duong khue",
    "lac long quan",
    "ngo gia tu",
    "lo ren",
    "hoang cau",
    "do quang",
    "phuong liet",
    "hoang tang bi",
    "nguyen trai",
    "lang",
    "tran duy hung",
}


def test_street_key_drops_road_word():
    assert street_key("Phố Nguyễn Hữu Huân") == "nguyen huu huan"
    assert street_key("Đường Láng") == "lang"


def test_address_street_reads_common_forms():
    cases = {
        "69 P. Dương Khuê": "duong khue",
        "292D Đ. Lạc Long Quân, Quận Tây Hồ": "lac long quan",
        "554 Đ. Ngô Gia Tự": "ngo gia tu",
        "15 P. Lò Rèn": "lo ren",
        "Số 12 Ngõ 34 Ngách 5 Hoàng Cầu": "hoang cau",
        "19, Đỗ Quang": "do quang",
        "5/156 Phương Liệt, quận Thanh Xuân": "phuong liet",
        "132/Hoàng Tăng Bí": "hoang tang bi",
        "Ngõ 73 Nguyễn Trãi đi vào 100m": "nguyen trai",
        "1 Đường Láng": "lang",
    }
    for address, street in cases.items():
        assert address_street(address, KNOWN) == street, address


def test_address_street_does_not_guess():
    assert address_street("Khu Đô Thị Văn Phú", KNOWN) is None
    assert address_street("Phường Láng, Hà Nội", KNOWN) is None  # tên phường, không phải phố
    assert address_street(None, KNOWN) is None


def test_name_flags():
    assert name_flags("Sữa Chua Trân Châu Hạ Long", "cafe") == []
    assert name_flags("Sửa chữa điện thoại 24h", "cafe")[0][0] == "fail"
    assert any(level == "fail" for level, _ in name_flags("Bánh cốm 0904723923", "restaurant"))
    assert name_flags("Phở Thìn", "cafe")[0][0] == "warn"


def overture_place(**extra) -> Signals:
    base = dict(
        name="Cộng Cà Phê",
        category="cafe",
        address="1 Trần Duy Hưng",
        imported_from="overture",
        in_latest=True,
        confidence=0.95,
        page_months=3,
        street="tran duy hung",
        street_m=40,
        street_words=3,
    )
    return Signals(**(base | extra))


def test_single_source_confident_and_on_its_street_is_ok():
    verdict = judge(overture_place())
    assert verdict.status == "ok", verdict.checks


def test_low_confidence_needs_a_person():
    assert judge(overture_place(confidence=0.6)).status == "review"


def test_far_from_its_street_is_a_conflict():
    verdict = judge(overture_place(street_m=3200))
    assert verdict.status == "conflict"
    assert any("3,2 km" in c.text for c in verdict.checks)


def test_city_centroid_is_a_conflict():
    assert judge(overture_place(same_point=60)).status == "conflict"


def test_second_source_confirms_without_overture_confidence():
    s = overture_place(
        imported_from="osm",
        in_latest=None,
        confidence=None,
        page_months=None,
        street=None,
        street_m=None,
        address=None,
        matches=[Match("Facebook (qua Overture)", 12, "Cong Caphe", "cafe")],
    )
    assert judge(s).status == "ok"


def test_closed_elsewhere_or_reported_is_a_conflict():
    closed = overture_place(matches=[Match("OpenStreetMap", 5, "Cộng", None, closed=True)])
    assert judge(closed).status == "conflict"
    assert judge(overture_place(reports=["quán đã đóng cửa"])).status == "conflict"


def test_never_ok_without_location_evidence():
    assert judge(overture_place(street=None, street_m=None)).status == "review"


def test_merged_source_proves_existence_not_location():
    merged = Match("Foursquare (qua Overture)", 0, "KFC", "restaurant", located=False)
    s = overture_place(confidence=0.7, street=None, street_m=None, address=None, matches=[merged])
    verdict = judge(s)
    assert verdict.status == "review"
    assert not any(c.key == "vi_tri" and c.level == "ok" for c in verdict.checks)


def test_chain_list_alone_is_not_proof_it_still_exists():
    place = overture_place(
        name="Circle K",
        category="convenience",
        confidence=0.8,
        chain_only=True,
        street="tran duy hung",
        street_m=20,
        street_words=3,
    )
    verdict = judge(place)
    assert verdict.status == "review"
    assert any("chưa gỡ nơi đã đóng" in c.text for c in verdict.checks)


def test_food_words_do_not_flag_service_places():
    assert name_flags("Nhà thuốc và mỹ phẩm An Khang", "pharmacy") == []
    assert name_flags("Mỹ phẩm Hàn Quốc", "restaurant")[0][0] == "fail"


def test_origin_of_ignores_overture_itself():
    sources = [
        {"dataset": "Overture", "update_time": "2026-11-18T00:00:00Z"},
        {"dataset": "AllThePlaces", "update_time": "2026-11-07T10:00:00Z"},
    ]
    assert origin_of(sources) == ("AllThePlaces", date(2026, 11, 7))
    assert origin_of(None) == (None, None)
