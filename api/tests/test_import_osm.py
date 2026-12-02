from app.jobs.import_osm import to_row


def element(**tags):
    return {"type": "node", "id": 1, "lat": 21.03, "lon": 105.8, "tags": tags}


def test_maps_cafe():
    row = to_row(element(amenity="cafe", name="Cà phê A", opening_hours="24/7"))
    assert row["category"] == "cafe"
    assert row["source_id"] == "node/1"
    assert row["open_minutes"] is not None


def test_unknown_hours_stay_unknown():
    assert to_row(element(shop="convenience", name="B"))["open_minutes"] is None


def test_skips_bars_and_unnamed():
    assert to_row(element(amenity="bar", name="C")) is None
    assert to_row(element(amenity="cafe")) is None
