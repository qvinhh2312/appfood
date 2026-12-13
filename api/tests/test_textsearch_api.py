"""Ô tìm theo câu chữ trên database thật: cần Postgres đã migrate (đặt RUN_DB_TESTS=1)."""

import os

import pytest
from conftest import LAT, LNG, fake

from app.jobs.import_osm import save

pytestmark = pytest.mark.skipif(not os.getenv("RUN_DB_TESTS"), reason="cần Postgres")


def test_search_by_text(client):
    area = {"lat": LAT, "lng": LNG, "radius_m": 1000}
    found = client.post("/search", json={"area": area, "q": "ca phe mo"}).json()
    assert [p["name"] for p in found["places"]] == ["Cà phê Mở"]
    # Gõ sai: không đúng chữ nào thì đưa tên gần giống và nói rõ.
    fuzzy = client.post("/search", json={"area": area, "q": "quan khong ro"}).json()
    assert [p["name"] for p in fuzzy["places"]] == ["Quán Không Rõ"]
    typo = client.post("/search", json={"area": area, "q": "khnog ro quan"}).json()
    assert typo["notes"] and "gần giống" in typo["notes"][0]
    hours = client.post("/search", json={"area": area, "q": "cafe mở 24h"}).json()
    assert [p["name"] for p in hours["places"]] == ["Cà phê Mở"]
    assert hours["unknown_hours"] == 1 and "mở cả ngày đêm" in hours["understood"]
    # Điều chưa có dữ liệu thì trả rỗng kèm lý do, không lấp chỗ bằng quán khác.
    quiet = client.post("/search", json={"area": area, "q": "cafe yên tĩnh"}).json()
    assert quiet["places"] == [] and quiet["notes"]


def test_street(client):
    rows = [
        fake(90 + n, LAT + 0.0001 * n, amenity="cafe", name=f"Quán Phố Thử {n}")
        | {"address": f"{n} Phố Thử Nghiệm Riêng"}
        for n in range(1, 4)
    ]
    client.portal.call(save, rows)
    area = {"lat": LAT, "lng": LNG, "radius_m": 1000}
    for text in ("cafe gần Thử Nghiệm Riêng", "cafe trên đường Thử Nghiệm Riêng"):
        found = client.post("/search", json={"area": area, "q": text})
        assert found.status_code == 200, found.text
        body = found.json()
        assert body["center"] and abs(body["center"]["lat"] - LAT) < 0.001
        assert {p["name"] for p in body["places"]} >= {f"Quán Phố Thử {n}" for n in range(1, 4)}


def test_name_search_can_span_the_city(client):
    """Chưa chọn vùng thì tìm tên lấy cả thành phố; chọn vùng rồi mới khoanh bán kính."""
    far = fake(95, LAT + 0.12, amenity="cafe", name="Chuỗi Thử Xa Lắm")
    near = fake(96, LAT + 0.0001, amenity="cafe", name="Chuỗi Thử Xa Lắm Gần")
    client.portal.call(save, [far, near])
    area = {"lat": LAT, "lng": LNG, "radius_m": 1000}
    narrow = client.post("/search", json={"area": area, "q": "Chuỗi Thử Xa Lắm"}).json()
    assert [p["name"] for p in narrow["places"]] == ["Chuỗi Thử Xa Lắm Gần"]
    wide = client.post(
        "/search", json={"area": area, "q": "Chuỗi Thử Xa Lắm", "city_wide": True}
    ).json()
    # Quán xa hơn 13 km vẫn có, gần đứng trước.
    assert [p["name"] for p in wide["places"]] == ["Chuỗi Thử Xa Lắm Gần", "Chuỗi Thử Xa Lắm"]
