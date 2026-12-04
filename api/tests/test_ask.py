"""Câu hỏi của trợ lý và điểm đi người dùng gõ."""

import asyncio

from app.schemas import Question
from app.services import landmarks


def options(*given):
    return Question(question="Bạn thích view kiểu nào?", options=list(given)).options


def test_anything_goes_is_not_a_choice():
    kept = ["View hồ", "View phố"]
    for any_answer in ("Ai cũng được", "View nào cũng ok", "Sao cũng được", "Không quan trọng"):
        assert options(*kept, any_answer) == kept
    assert options("Tuỳ bạn", *kept) == kept
    # "Không muốn nói" là một câu trả lời thật cho tuổi, giới tính.
    assert "Không muốn nói" in options("Nam", "Nữ", "Không muốn nói")
    # Bỏ hết thì còn một nút: giữ nguyên.
    assert len(options("View hồ", "Ai cũng được")) == 2


def test_start_point_from_street_is_marked_approximate(monkeypatch):
    asked = []

    async def street(session, name):
        asked.append(name)
        return landmarks.Spot(f"Đường {name}", 21.04, 105.8)

    monkeypatch.setattr(landmarks, "street_spot", street)
    monkeypatch.setattr(landmarks.geocoding.settings, "goong_api_key", "")

    def find(text):
        return asyncio.run(landmarks.start_spot(None, text))

    spot, approximate = find("Số 118 ngõ 5 Nguyễn Khánh Toàn, Cầu Giấy")
    assert approximate and asked == ["Nguyễn Khánh Toàn"]
    # Có số nhà thì "Cầu Giấy" là con đường, không phải cả khu.
    assert find("118 Cầu Giấy")[0].label == "giữa đường Cầu Giấy"
    assert find("hồ gươm")[0].label == "Hồ Gươm"
