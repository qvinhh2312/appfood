"""Vòng lặp tool tự viết (mục 4 và 5), có stream."""

from collections.abc import AsyncIterator
from dataclasses import dataclass, field

from anthropic import AsyncAnthropic
from sqlalchemy.ext.asyncio import AsyncSession

from app.agent.prompt import SYSTEM, TOOLS
from app.agent.refs import Refs, RefStream
from app.agent.tools import ToolError, run_tool
from app.config import settings
from app.schemas import Area
from app.services.recommend import Taste

MAX_TOOL_ROUNDS = 6  # mục 5: giới hạn chi phí và độ trễ
MAX_TOKENS = 8_000  # gồm cả phần suy nghĩ của model

# USD mỗi triệu token của claude-haiku-5-5 với prompt dưới 100K (bảng giá cập nhật 11/2026).
# Đổi model thì sửa bảng này.
PRICE = {"input": 0.10, "output": 0.50, "cache_read": 0.01, "cache_write": 0.125}


# Sự kiện chuyển việc cho giao diện -> câu nói kèm.
HANDOFFS = {
    "pin": "Ok luôn! Bạn ghim đúng chỗ muốn đến quanh {label} rồi chọn bán kính nha.",
    "service": "Để mình tìm liền, bạn xem ngay bên dưới nha.",
    "branches": 'Mấy chỗ tên "{name}" mình để ngay bên dưới, bạn muốn tới chỗ nào thì chạm nha.',
}


class AgentError(Exception):
    """Lỗi có thông báo hiện được cho người dùng. Lượt chat lỗi không được lưu."""


@dataclass
class Usage:
    input: int = 0
    output: int = 0
    cache_read: int = 0
    cache_write: int = 0

    def add(self, usage) -> None:
        self.input += usage.input_tokens
        self.output += usage.output_tokens
        self.cache_read += usage.cache_read_input_tokens or 0
        self.cache_write += usage.cache_creation_input_tokens or 0

    @property
    def cost_usd(self) -> float:
        return sum(getattr(self, key) * price for key, price in PRICE.items()) / 1_000_000


@dataclass
class Turn:
    """Một lượt hỏi đáp: tin nhắn mới (chỉ nối thêm) và lượng token đã dùng."""

    messages: list[dict]
    usage: Usage = field(default_factory=Usage)


async def run_turn(
    client: AsyncAnthropic,
    session: AsyncSession,
    history: list[dict],
    turn: Turn,
    area: Area,
    refs: Refs,
    pinned: str | None = None,
    taste: Taste | None = None,
    answering: bool = False,
    partial: bool = False,
) -> AsyncIterator[dict]:
    wrote_text = False
    for round_number in range(MAX_TOOL_ROUNDS + 1):
        extra = {}
        if round_number == MAX_TOOL_ROUNDS:  # hết lượt: buộc trả lời bằng chữ
            extra["tool_choice"] = {"type": "none"}
        elif round_number == 0 and (answering or partial):
            # Người dùng vừa trả lời câu hỏi: lượt này phải làm ra thứ gì đó trên màn hình, không
            # được chỉ nói "trả lời tiếp nhé". Mới trả lời một phần thì tìm luôn.
            extra["tool_choice"] = (
                {"type": "tool", "name": "search_places"} if partial else {"type": "any"}
            )
        stream_refs = RefStream(refs)
        separate = wrote_text
        try:
            async with client.messages.stream(
                model=settings.chat_model,
                max_tokens=MAX_TOKENS,
                system=SYSTEM,
                tools=TOOLS,
                messages=history + turn.messages,
                output_config={"effort": settings.chat_effort},
                cache_control={"type": "ephemeral"},
                **extra,
            ) as stream:
                async for event in stream:
                    if event.type != "text":
                        continue
                    text = stream_refs.feed(event.text)
                    if text:
                        yield {"type": "text", "text": ("\n\n" if separate else "") + text}
                        separate, wrote_text = False, True
                response = await stream.get_final_message()
        except ValueError as error:  # đầu vào tool không phải JSON
            raise AgentError(
                "Ui, mình trả lời bị lỗi mất rồi. Bạn nhắn lại giúp mình nha."
            ) from error

        turn.usage.add(response.usage)
        if rest := stream_refs.flush():
            yield {"type": "text", "text": rest}
        if response.stop_reason == "refusal":
            raise AgentError("Cái này mình chưa giúp được, bạn hỏi chuyện đi ăn đi chơi nha.")
        if response.stop_reason == "max_tokens":
            raise AgentError("Mình nói dài quá rồi, bạn hỏi gọn hơn chút nha.")

        # Giữ nguyên mọi block (kể cả thinking) để lượt sau gửi lại đúng như cũ.
        content = [b.model_dump(mode="json", exclude_none=True) for b in response.content]
        turn.messages.append({"role": "assistant", "content": content})
        calls = [b for b in response.content if b.type == "tool_use"]
        if not calls:
            return

        results = []
        handoff = None
        for call in calls:
            if handoff:  # đang chờ người dùng làm tiếp trên giao diện thì không hỏi hay tìm thêm
                results.append(_result(call.id, "Chưa chạy: đang chờ người dùng."))
                continue
            try:
                output, ui_event = await run_tool(
                    call.name,
                    call.input,
                    session,
                    area,
                    refs,
                    pinned=pinned,
                    taste=taste,
                    by_rating=partial,
                )
            except ToolError as error:
                results.append(_result(call.id, str(error), is_error=True))
                continue
            results.append(_result(call.id, output))
            if ui_event:
                if ui_event["type"] in HANDOFFS:
                    handoff = ui_event
                yield ui_event
        turn.messages.append({"role": "user", "content": results})
        if handoff:  # lượt dừng ở đây; câu mời là cố định, không cần gọi model thêm
            invite = HANDOFFS[handoff["type"]].format(**handoff)
            turn.messages.append(
                {"role": "assistant", "content": [{"type": "text", "text": invite}]}
            )
            yield {"type": "text", "text": ("\n\n" if wrote_text else "") + invite}
            return
    raise AgentError("Mình loay hoay hơi lâu, bạn nói cụ thể hơn chút nha.")


def _result(tool_use_id: str, content: str, is_error: bool = False) -> dict:
    result = {"type": "tool_result", "tool_use_id": tool_use_id, "content": content}
    if is_error:
        result["is_error"] = True
    return result
