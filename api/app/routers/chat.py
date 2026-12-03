import json
import logging
import uuid
from datetime import UTC, datetime, timedelta
from functools import lru_cache

import anthropic
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import StreamingResponse
from redis.asyncio import Redis
from redis.exceptions import RedisError
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.agent.loop import AgentError, Turn, run_turn
from app.agent.prompt import PROMPT_VERSION
from app.agent.refs import Refs
from app.config import settings
from app.db import SessionLocal, get_session
from app.models import Conversation, Message
from app.schemas import ChatRequest
from app.services import limits, recommend
from app.services.opening_hours import DAYS, VN_TZ

router = APIRouter(prefix="/chat", tags=["chat"])
log = logging.getLogger("appfood.chat")

MAX_TURNS = 20  # cuộc dài hơn thì tốn token, mở cuộc mới
RETENTION = timedelta(days=180)
OPENROUTER_URL = "https://openrouter.ai/api"


@lru_cache
def _anthropic() -> anthropic.AsyncAnthropic:
    if settings.openrouter_api_key:
        # Đã truyền auth_token thì SDK không đọc ANTHROPIC_API_KEY của máy, nên key đó không
        # bị gửi sang bên thứ ba.
        return anthropic.AsyncAnthropic(
            base_url=OPENROUTER_URL,
            auth_token=settings.openrouter_api_key,
            timeout=60,
        )
    return anthropic.AsyncAnthropic(api_key=settings.anthropic_api_key, timeout=60)


def get_client() -> anthropic.AsyncAnthropic:
    if not settings.chat_enabled:
        raise HTTPException(503, "Chat chưa bật: máy chủ chưa có API key")
    return _anthropic()


async def get_redis():
    redis = limits.create_redis()
    try:
        yield redis
    finally:
        await redis.aclose()


@router.get("/status")
async def status():
    return {
        "enabled": settings.chat_enabled,
        "via": "OpenRouter" if settings.openrouter_api_key else None,
    }


def _user_message(request: ChatRequest) -> dict:
    now = datetime.now(VN_TZ)
    context = [
        f"Giờ Hà Nội: {DAYS[now.weekday()]} {now:%H:%M %d/%m/%Y}",
        f"Bán kính vùng ghim: {request.area.radius_m} m",
    ]
    if request.pinned:
        context.append(
            f"Người dùng đã tự ghim vị trí và chọn bán kính ở {request.pinned}. "
            "Không gọi set_area cho chỗ này nữa."
        )
    if request.criteria:
        context.append(f"Bảng tick hiện tại: {request.criteria.model_dump_json()}")
    return {
        "role": "user",
        "content": [
            {"type": "text", "text": "<boi_canh>\n" + "\n".join(context) + "\n</boi_canh>"},
            {"type": "text", "text": request.message},
        ],
    }


async def _load(session: AsyncSession, conversation_id: uuid.UUID | None):
    """Trả về (cuộc trò chuyện, lịch sử). Cuộc không nối tiếp được thì mở cuộc mới."""
    if conversation_id:
        conversation = await session.get(Conversation, conversation_id)
        if (
            conversation
            and conversation.prompt_version == PROMPT_VERSION
            and conversation.turns < MAX_TURNS
        ):
            rows = await session.scalars(
                select(Message)
                .where(Message.conversation_id == conversation.id)
                .order_by(Message.seq)
            )
            return conversation, [{"role": m.role, "content": m.content} for m in rows]
    return (
        Conversation(
            id=uuid.uuid4(),
            prompt_version=PROMPT_VERSION,
            refs=[],
            turns=0,
            input_tokens=0,
            output_tokens=0,
            cache_read_tokens=0,
            cache_write_tokens=0,
            cost_usd=0,
        ),
        [],
    )


async def _save(session, conversation: Conversation, history: list, turn: Turn, refs: Refs):
    await session.execute(
        delete(Conversation).where(Conversation.updated_at < datetime.now(UTC) - RETENTION)
    )
    conversation.refs = refs.entries
    conversation.turns += 1
    conversation.input_tokens += turn.usage.input
    conversation.output_tokens += turn.usage.output
    conversation.cache_read_tokens += turn.usage.cache_read
    conversation.cache_write_tokens += turn.usage.cache_write
    conversation.cost_usd += turn.usage.cost_usd
    conversation.updated_at = func.now()
    session.add(conversation)
    await session.flush()
    # Khoá chính (conversation_id, seq) chặn hai lượt song song ghi chồng lên nhau.
    session.add_all(
        Message(conversation_id=conversation.id, seq=len(history) + i, **message)
        for i, message in enumerate(turn.messages)
    )
    await session.commit()


def _sse(event: dict) -> str:
    return f"data: {json.dumps(event, ensure_ascii=False)}\n\n"


@router.post("")
async def chat(
    body: ChatRequest,
    request: Request,
    client: anthropic.AsyncAnthropic = Depends(get_client),
    redis: Redis = Depends(get_redis),
):
    try:
        reason = await limits.take_chat_quota(
            redis, request.client.host if request.client else "unknown"
        )
    except RedisError as error:  # không đếm được thì không gọi LLM
        log.error("Redis lỗi: %s", type(error).__name__)
        raise HTTPException(503, "Chat tạm thời không dùng được") from error
    if reason:
        raise HTTPException(429, reason)

    async def events():
        try:
            async with SessionLocal() as session:
                conversation, history = await _load(session, body.conversation_id)
                refs = Refs(conversation.refs)
                turn = Turn(messages=[_user_message(body)])
                yield _sse({"type": "conversation", "id": str(conversation.id)})
                taste = await recommend.load(session, body.device)
                async for event in run_turn(
                    client, session, history, turn, body.area, refs, body.pinned, taste
                ):
                    yield _sse(event)
                await _save(session, conversation, history, turn, refs)
            log.info(
                "chat tokens in=%d out=%d cache_read=%d cost=%.6f USD",
                turn.usage.input,
                turn.usage.output,
                turn.usage.cache_read,
                turn.usage.cost_usd,
            )
            yield _sse({"type": "done"})
        except AgentError as error:
            yield _sse({"type": "error", "message": str(error)})
        except anthropic.RateLimitError:
            yield _sse({"type": "error", "message": "Trợ lý đang quá tải, thử lại sau ít phút."})
        except anthropic.APIStatusError as error:
            log.error("Claude API %s: %s", error.status_code, error.message)
            yield _sse({"type": "error", "message": "Trợ lý gặp lỗi, bạn thử lại sau."})
        except anthropic.APIConnectionError:
            yield _sse({"type": "error", "message": "Không kết nối được trợ lý."})
        except Exception:
            log.exception("Lỗi chat")
            yield _sse({"type": "error", "message": "Có lỗi xảy ra, bạn thử lại."})

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
    )


@router.delete("/{conversation_id}", status_code=204)
async def delete_conversation(
    conversation_id: uuid.UUID, session: AsyncSession = Depends(get_session)
):
    # Mã cuộc trò chuyện ngẫu nhiên chỉ người tạo biết; thay bằng kiểm tra chủ sở hữu khi có
    # tài khoản.
    await session.execute(delete(Conversation).where(Conversation.id == conversation_id))
    await session.commit()
    return Response(status_code=204)
