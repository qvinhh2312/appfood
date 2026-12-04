import uuid
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace

from app.jobs.gather_evidence import pick, read_answer
from app.jobs.import_overture import classify
from app.services import aspects, quality
from app.services.ranking import group_criteria

NOW = datetime(2026, 12, 4, 12, tzinfo=UTC)


def review(place, rating, tags=(), days=0, author=None, network=None, read=None, body=None):
    return quality.Evidence(
        place=place,
        author=author or uuid.uuid4().hex,
        network=network or uuid.uuid4().hex,
        rating=rating,
        tags=list(tags),
        aspects=read or {},
        written=NOW - timedelta(days=days),
        joined=None,
        verified=True,
        body=body,
    )


def board(reviews, ticked=(), taste=None):
    criteria = group_criteria("cafe", list(ticked))
    return quality.Board("cafe", reviews, criteria, taste or {}, NOW)


def test_bayes_average_from_the_design_example():
    assert round(quality.smoothed(20, 3.8, [(1, 5)] * 3), 2) == 3.96
    assert round(quality.smoothed(20, 3.8, [(1, 4.6)] * 2000), 2) == 4.59


def test_a_review_loses_half_its_weight_after_half_a_year():
    assert quality.time_weight(0) == 1
    assert quality.time_weight(180) == 0.5


def test_similar_taste_weighs_more_and_unknown_is_neutral():
    assert quality.similarity_weight(quality.cosine({"yen_tinh": 1}, {"yen_tinh": 2})) == 1.5
    assert quality.similarity_weight(quality.cosine({"yen_tinh": 1}, {"nhau": 1})) == 0.5
    assert quality.similarity_weight(quality.cosine({}, {"nhau": 1})) == 1.0


def test_new_accounts_crowded_networks_and_copied_text_count_less():
    place = uuid.uuid4()
    plain = review(place, 5)
    young = review(place, 5)
    young.joined = young.written - timedelta(days=1)
    twins = [review(place, 5, network="mot-mang") for _ in range(2)]
    copied = [review(place, 5, body="Quán rất ngon, nên ghé thử nhé!") for _ in range(2)]
    quality.set_trust([plain, young, *twins, *copied])
    assert plain.weight_trust == 1
    assert young.weight_trust == 0.6
    assert [r.weight_trust for r in twins] == [0.5, 0.5]
    assert [r.weight_trust for r in copied] == [0.3, 0.3]


def test_few_perfect_reviews_do_not_beat_many_good_ones():
    few, many, other = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    reviews = [review(few, 5)] * 1 + [review(many, 5) for _ in range(30)]
    reviews += [review(other, 3) for _ in range(30)]
    scored = board(reviews)
    assert scored.score(many)[0] > scored.score(few)[0] > scored.score(other)[0]


def test_the_ticked_criterion_decides():
    photo, study = uuid.uuid4(), uuid.uuid4()
    reviews = [review(photo, 5, ["check_in"]) for _ in range(12)]
    reviews += [review(photo, 2, ["ngoi_hoc"]) for _ in range(3)]
    reviews += [review(study, 5, ["ngoi_hoc"]) for _ in range(3)]
    scored = board(reviews, ticked=["ngoi_hoc"])
    assert scored.score(study)[0] > scored.score(photo)[0]
    parts = {p.label: p for p in scored.score(study)[1]}
    assert parts[quality.OVERALL].importance == quality.UNTICKED
    assert [p.importance for p in parts.values() if p.label != quality.OVERALL] == [quality.TICKED]


def test_aspects_read_from_text_beat_the_overall_stars():
    strong, weak = uuid.uuid4(), uuid.uuid4()
    reviews = [review(strong, 4, read={"a_do_uong": 5}) for _ in range(5)]
    reviews += [review(weak, 4, read={"a_do_uong": 2}) for _ in range(5)]
    scored = board(reviews)
    assert scored.score(strong)[0] > scored.score(weak)[0]
    assert "Đồ uống" in [p.label for p in scored.score(strong)[1]]


def test_only_known_aspects_with_whole_stars_are_kept():
    found = aspects.clean("cafe", {"a_gia": 4, "yen_tinh": 5, "a_nuoc_dung": 3, "a_do_uong": 9})
    assert found == {"a_gia": 4, "yen_tinh": 5}
    assert aspects.clean("cafe", "5 sao") == {}


def test_web_evidence_needs_a_cited_link_that_is_not_google_maps():
    def item(name, url):
        return f'{{"name": "{name}", "url": "{url}", "purposes": ["yen_tinh", "bịa"]}}'

    cited = ["https://baiviet.vn/a", "https://www.google.com/maps/place/x"]
    message = {
        "content": "["
        + ",".join(
            [
                item("Quán A", cited[0]),
                item("Quán B", cited[1]),
                item("Quán C", "https://baiviet.vn/khong-co"),
            ]
        )
        + "]",
        "annotations": [{"type": "url_citation", "url_citation": {"url": u}} for u in cited],
    }
    assert [(i["name"], i["purposes"]) for i in read_answer(message, "cafe")] == [
        ("Quán A", ["yen_tinh"])
    ]
    assert read_answer({"content": "không tìm thấy"}, "cafe") == []


def test_web_names_match_exactly_one_place_or_nothing():
    here = SimpleNamespace(name="Cà Phê Ashtray", address="Ngõ 170 Hoàng Ngân")
    far = SimpleNamespace(name="Cà Phê Ashtray", address="12 Trần Duy Hưng")
    item = {"name": "Ashtray Coffee (Hoàng Ngân)", "address": None}
    assert pick(item, [here]) is here
    assert pick(item, [here, far]) is None  # hai cơ sở mà không có địa chỉ thì bỏ
    assert pick(item | {"address": "170 Hoàng Ngân"}, [here, far]) is here


def test_pottery_shops_are_not_cafes():
    assert classify("beverage_shop", "", "Ấm Chén Bát Tràng - Gốm Nhật Minh", 0.9) is None
    assert classify("cafe", "cafe", "Gốm Sứ Coffee", 0.9) == "cafe"
