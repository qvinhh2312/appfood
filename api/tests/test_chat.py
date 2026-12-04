"""Agent chạy với client Claude giả; database và Redis thật (đặt RUN_DB_TESTS=1)."""

import json
import os
import uuid
from types import SimpleNamespace

import pytest
from anthropic.types import Message as ApiMessage
from conftest import LAT, LNG, fake
from sqlalchemy import delete, select

from app.config import settings
from app.db import SessionLocal
from app.jobs.import_osm import save
from app.main import app
from app.models import Conversation, Message
from app.routers import chat as chat_router
from app.routers.chat import get_client
from app.services import limits

pytestmark = pytest.mark.skipif(not os.getenv("RUN_DB_TESTS"), reason="cần Postgres và Redis")

AREA = {"lat": LAT, "lng": LNG, "radius_m": 1000}


def reply(*blocks, stop_reason=None):
    if stop_reason is None:
        stop_reason = "tool_use" if any(b["type"] == "tool_use" for b in blocks) else "end_turn"
    return ApiMessage.model_validate(
        {
            "id": "msg_test",
            "type": "message",
            "role": "assistant",
            "model": "claude-haiku-5-5",
            "content": list(blocks),
            "stop_reason": stop_reason,
            "stop_sequence": None,
            "usage": {"input_tokens": 100, "output_tokens": 20},
        }
    )


def text(value):
    return {"type": "text", "text": value}


def tool(name, arguments, call_id="toolu_1"):
    return {"type": "tool_use", "id": call_id, "name": name, "input": arguments}


class FakeStream:
    def __init__(self, message):
        self.message = message

    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        return False

    async def __aiter__(self):
        for block in self.message.content:
            if block.type == "text":
                for i in range(0, len(block.text), 3):  # cắt vụn để thử bộ thay mã
                    yield SimpleNamespace(type="text", text=block.text[i : i + 3])

    async def get_final_message(self):
        return self.message


class FakeClaude:
    def __init__(self):
        self.replies, self.requests = [], []
        self.messages = self

    def stream(self, **request):
        self.requests.append(json.loads(json.dumps(request)))
        return FakeStream(self.replies.pop(0))


@pytest.fixture
def claude(client, monkeypatch):
    fake_claude = FakeClaude()
    app.dependency_overrides[get_client] = lambda: fake_claude
    # Mỗi test một khoá đếm riêng, không đụng bộ đếm thật.
    monkeypatch.setattr(limits, "_SECRET", uuid.uuid4().bytes)
    monkeypatch.setattr(settings, "chat_daily_limit_total", 10**9)
    created = []
    fake_claude.created = created
    yield fake_claude
    app.dependency_overrides.clear()

    async def remove():
        async with SessionLocal() as session:
            await session.execute(delete(Conversation).where(Conversation.id.in_(created)))
            await session.commit()

    client.portal.call(remove)


def chat(client, claude, message="tìm cafe", **extra):
    response = client.post("/chat", json={"message": message, "area": AREA, **extra})
    assert response.status_code == 200, response.text
    events = [json.loads(line[6:]) for line in response.text.splitlines() if line]
    claude.created.append(uuid.UUID(events[0]["id"]))
    return events


def answer(events):
    return "".join(e["text"] for e in events if e["type"] == "text")


def stored(client, conversation_id):
    async def load():
        async with SessionLocal() as session:
            query = select(Message).where(Message.conversation_id == uuid.UUID(conversation_id))
            return [m.content for m in await session.scalars(query.order_by(Message.seq))]

    return client.portal.call(load)


def test_search_then_answer_uses_real_names(client, claude):
    claude.replies = [
        reply(tool("search_places", {"category": "cafe", "open_now": True})),
        reply(text("Bạn thử [[P1]] nhé, đừng tìm [[P7]].")),
    ]
    events = chat(client, claude)
    assert [e["type"] for e in events][-1] == "done"
    places = next(e for e in events if e["type"] == "places")["result"]
    assert [m["place"]["name"] for m in places["matches"]] == ["Cà phê Mở"]
    assert answer(events) == "Bạn thử Cà phê Mở nhé, đừng tìm ."
    # Toạ độ ghim không được gửi cho model.
    sent = json.dumps(claude.requests, ensure_ascii=False)
    assert str(LNG) not in sent
    assert claude.requests[0]["model"] == settings.chat_model


QUESTION = {"question": "Bạn đi mấy người?", "options": ["1", "2", "3 đến 5"]}


def test_next_turn_replays_history_unchanged(client, claude):
    thinking = {"type": "thinking", "thinking": "", "signature": "chu-ky"}
    claude.replies = [
        reply(thinking, tool("ask_user", {"questions": [QUESTION]})),
        reply(text("Bạn chọn giúp mình nhé.")),
        reply(text("Được.")),
    ]
    first = chat(client, claude)
    asked = next(e for e in first if e["type"] == "questions")["questions"]
    assert asked == [{**QUESTION, "multi": False}]
    conversation = first[0]["id"]
    before = stored(client, conversation)

    second = chat(client, claude, "gần hơn", conversation_id=conversation)
    assert second[0]["id"] == conversation
    replayed = claude.requests[-1]["messages"]
    assert [m["content"] for m in replayed[: len(before)]] == before
    assert before[1][0] == thinking
    assert replayed[-1]["content"][-1]["text"] == "gần hơn"


def test_invalid_tool_input_is_returned_to_model(client, claude):
    claude.replies = [
        reply(tool("search_places", {"category": "cafe", "required": ["pho"]})),
        reply(text("Xin lỗi.")),
    ]
    events = chat(client, claude)
    result = claude.requests[1]["messages"][-1]["content"][0]
    assert result["is_error"] is True and "pho" in result["content"]
    assert not any(e["type"] == "places" for e in events)


def test_tool_rounds_are_capped(client, claude):
    claude.replies = [
        reply(tool("get_place_detail", {"ref": "P1"}, f"toolu_{i}")) for i in range(7)
    ]
    events = chat(client, claude)
    assert events[-1]["type"] == "error"
    assert len(claude.requests) == 7
    assert claude.requests[-1]["tool_choice"] == {"type": "none"}


def test_refused_turn_is_not_stored(client, claude):
    claude.replies = [reply(stop_reason="refusal")]
    events = chat(client, claude)
    assert events[-1]["type"] == "error"
    assert stored(client, events[0]["id"]) == []


def test_daily_limit(client, claude, monkeypatch):
    monkeypatch.setattr(settings, "chat_daily_limit", 1)
    claude.replies = [reply(text("Chào."))]
    chat(client, claude)
    response = client.post("/chat", json={"message": "nữa", "area": AREA})
    assert response.status_code == 429


def test_delete_conversation(client, claude):
    claude.replies = [reply(text("Chào."))]
    conversation = chat(client, claude)[0]["id"]
    assert client.delete(f"/chat/{conversation}").status_code == 204
    assert stored(client, conversation) == []


def test_disabled_without_key(client, monkeypatch):
    monkeypatch.setattr(settings, "anthropic_api_key", "")
    monkeypatch.setattr(settings, "openrouter_api_key", "")
    assert client.get("/chat/status").json() == {"enabled": False, "via": None}
    assert client.post("/chat", json={"message": "a", "area": AREA}).status_code == 503


def criteria_search(client, **criteria):
    body = {"area": AREA, "criteria": {"category": "restaurant", **criteria}}
    return client.post("/search/criteria", json=body)


def names(response):
    return [m["place"]["name"] for m in response.json()["matches"]]


def test_criteria_search(client):
    morning = fake(
        5, LAT + 0.0005, amenity="restaurant", name="Phở Sáng", opening_hours="06:00-10:00"
    )
    client.portal.call(save, [morning])
    found = criteria_search(client, required=["pho"], arrive_at="07:00")
    assert names(found) == ["Phở Sáng"]  # "Phở Đóng" nghỉ cả tuần nên bị loại cứng
    assert found.json()["matches"][0]["guessed"] == ["Phở"]
    assert names(criteria_search(client, arrive_at="12:00")) == []
    assert criteria_search(client, excluded=["pho"], arrive_at="07:00").json()["total"] == 0
    partly = criteria_search(client, preferred=["pho", "cay"], arrive_at="07:00").json()
    assert partly["matches"][0]["missing"] == ["Cay"]
    # Không quán nào có bằng chứng cho điều cần tìm thì không gợi ý bừa.
    nothing = criteria_search(client, preferred=["cay"], arrive_at="07:00").json()
    assert nothing["matches"] == []
    assert any("không gợi ý bừa" in note for note in nothing["notes"])
    assert criteria_search(client, required=["pho"], preferred=["pho"]).status_code == 422
    assert criteria_search(client, arrive_at="25:00").status_code == 422
    dated = criteria_search(client, arrive_at="07:00", arrive_date="2026-12-04")
    assert names(dated) == ["Phở Sáng"]
    assert criteria_search(client, arrive_date="mai").status_code == 422


def test_places_without_the_chosen_dish_are_not_suggested(client):
    pho = fake(6, LAT + 0.0005, amenity="restaurant", name="Phở Cả Ngày", opening_hours="24/7")
    other = fake(7, LAT + 0.0006, amenity="restaurant", name="Quán Khác", opening_hours="24/7")
    client.portal.call(save, [pho, other])
    found = criteria_search(client, preferred=["pho"])
    assert "Phở Cả Ngày" in names(found) and "Quán Khác" not in names(found)
    assert any("chưa có dữ liệu về món bạn chọn" in note for note in found.json()["notes"])
    assert "Quán Khác" in names(criteria_search(client))  # không chọn tiêu chí thì giữ đủ
    # Đã chọn món mà không quán nào có thì không lấy quán khác lấp chỗ.
    assert names(criteria_search(client, preferred=["lau"])) == []


def test_openrouter_client_does_not_forward_anthropic_key(monkeypatch):
    monkeypatch.setenv("ANTHROPIC_API_KEY", "key-cua-anthropic")
    monkeypatch.setattr(settings, "openrouter_api_key", "key-openrouter")
    chat_router._anthropic.cache_clear()
    try:
        client = chat_router.get_client()
        assert str(client.base_url).startswith("https://openrouter.ai/api")
        assert client.auth_headers == {"Authorization": "Bearer key-openrouter"}
    finally:
        chat_router._anthropic.cache_clear()


def test_naming_a_place_asks_the_user_to_pin_and_stops(client, claude):
    claude.replies = [
        reply(
            tool("set_area", {"place": "ở ngay hồ Gươm", "radius_m": 500}),
            tool(
                "ask_user",
                {"questions": [{"question": "Đi mấy người?", "options": ["1", "2"]}]},
                "toolu_2",
            ),
        )
    ]
    events = chat(client, claude, "cafe rooftop ở hồ Gươm, bán kính 500m")
    pin = next(e for e in events if e["type"] == "pin")
    assert (pin["label"], pin["radius_m"]) == ("Hồ Gươm", 500)
    assert not [e for e in events if e["type"] in ("questions", "places")]
    assert "ghim" in answer(events) and "Hồ Gươm" in answer(events)
    assert len(claude.requests) == 1  # không gọi model thêm khi đang chờ ghim

    # Lượt sau, đã ghim: model gọi lại set_area cho chỗ đó thì chạy tiếp, không bắt ghim lại.
    claude.replies = [
        reply(tool("set_area", {"place": "hồ Gươm"}, "toolu_3")),
        reply(text("Ngồi nhìn hồ hay nhìn phố?")),
    ]
    again = chat(client, claude, "rooftop", conversation_id=events[0]["id"], pinned="Hồ Gươm")
    assert not [e for e in again if e["type"] == "pin"]
    assert "Không gọi set_area" in json.dumps(claude.requests[1]["messages"], ensure_ascii=False)
    assert stored(client, events[0]["id"])[3][0]["type"] == "text"


def test_asking_what_is_hot_opens_the_ranking(client, claude):
    claude.replies = [
        reply(tool("top_places", {"group": "cafe", "period": "week", "scope": "cau_giay"})),
        reply(text("Mình chưa đủ dữ liệu để xếp hạng.")),
    ]
    events = chat(client, claude, "tuần này cafe nào hot ở Cầu Giấy?")
    top = next(e for e in events if e["type"] == "top")
    assert (top["group"], top["period"], top["scope"]) == ("cafe", "week", "cau_giay")
    result = json.loads(claude.requests[1]["messages"][-1]["content"][0]["content"])
    assert (result["days"], result["scope"]) == (7, "Cầu Giấy")
    assert not [e for e in events if e["type"] in ("pin", "places")]


def test_urgent_needs_are_handed_to_the_interface(client, claude):
    claude.replies = [reply(tool("find_nearby", {"kind": "fuel"}))]
    events = chat(client, claude, "xe hết xăng rồi")
    assert next(e for e in events if e["type"] == "service")["kind"] == "fuel"
    assert "tìm liền" in "".join(e["text"] for e in events if e["type"] == "text")
    assert len(claude.requests) == 1  # không gọi model thêm lượt nào


def test_search_without_criteria_says_it_is_not_a_taste_match(client, claude):
    claude.replies = [
        reply(tool("search_places", {"category": "cafe"})),
        reply(text("Đây là mấy quán gần.")),
    ]
    events = chat(client, claude, "quán nào cũng được")
    result = next(e for e in events if e["type"] == "places")["result"]
    assert any(note.startswith("Chưa lọc theo") for note in result["notes"]) == bool(
        result["matches"]
    )


def test_places_shown_on_a_card_are_told_to_the_model(client, claude):
    cafe = client.get(
        "/places/search", params={"lat": LAT, "lng": LNG, "radius_m": 1000, "category": "cafe"}
    ).json()["places"][0]
    claude.replies = [reply(text("[[P1]] đang mở theo giờ ghi nha."))]
    events = chat(client, claude, "có chắc nó mở không", shown=[cafe["id"], str(uuid.uuid4())])
    context = claude.requests[0]["messages"][-1]["content"][0]["text"]
    assert "Thẻ trên màn hình" in context and "[[P1]]" in context and "[[P2]]" not in context
    assert str(LNG) not in context
    assert answer(events).startswith(cafe["name"])
