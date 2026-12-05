"""Thực thi tool của agent. Agent không truy cập database trực tiếp và không có tool ghi."""

import json
import uuid

from pydantic import BaseModel, ValidationError
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.agent.refs import Refs
from app.models import Place
from app.routers.places import columns, to_out
from app.schemas import (
    Area,
    BranchAsk,
    Criteria,
    Match,
    PlaceArea,
    Questions,
    ServiceAsk,
    TopAsk,
)
from app.services.landmarks import locate
from app.services.mentions import sources_for
from app.services.opening_hours import week_minute
from app.services.recommend import Taste
from app.services.search import search_by_criteria
from app.services.top import DISTRICTS, PERIODS, ranking

TOP_IN_CHAT = 5


class DetailInput(BaseModel):
    ref: str


class ToolError(Exception):
    pass


def _place_data(ref: str, place) -> dict:
    return {
        "ref": ref,
        "name": place.name,
        "address": place.address,
        "distance_m": place.distance_m,
        "open": place.is_open,
        "opening_hours": place.opening_hours,
        # Chỉ gửi con số; nội dung đánh giá không đưa vào model.
        "app_rating": place.rating,
        "app_reviews": place.review_count,
    }


def _match_data(ref: str, match: Match) -> dict:
    return {
        **_place_data(ref, match.place),
        "matched": match.matched,
        "missing": match.missing,
        "guessed": match.guessed,
        "recommended": [r.model_dump() for r in match.recommended],
        "recent_sources": match.place.recent_sources,
        "taste_reasons": match.because,
        "similar_reviewers": match.peers.model_dump() if match.peers else None,
    }


def _recommendations(place) -> list[dict]:
    tags = sorted({p for m in place.mentions for p in m.purposes})
    return [{"tag": tag, "sources": sources_for(place.mentions, [tag])} for tag in tags]


async def run_tool(
    name: str,
    arguments: object,
    session: AsyncSession,
    area: Area,
    refs: Refs,
    pinned: str | None = None,
    taste: Taste | None = None,
    by_rating: bool = False,
) -> tuple[str, dict | None]:
    """Trả về (nội dung cho model, sự kiện cho giao diện)."""
    try:
        if name == "ask_user":
            asked = Questions.model_validate(arguments)
            event = {"type": "questions", **asked.model_dump(mode="json")}
            done = (
                "Đã hiện câu hỏi cho người dùng. Chờ họ trả lời. Câu hỏi đã nằm trên màn "
                "hình: nói thêm nhiều nhất một câu cảm nhận ngắn, không đặt câu hỏi, "
                "không kể lại lựa chọn."
            )
            return done, event

        if name == "find_nearby":
            wanted = ServiceAsk.model_validate(arguments)
            return "Giao diện đang tìm giúp người dùng.", {"type": "service", "kind": wanted.kind}

        if name == "find_branches":
            wanted = BranchAsk.model_validate(arguments)
            return "Giao diện đang liệt kê các cơ sở.", {"type": "branches", "name": wanted.name}

        if name == "set_area":
            wanted = PlaceArea.model_validate(arguments)
            spot = await locate(session, wanted.place)
            if spot is None:
                raise ToolError(
                    f"Không định vị được {wanted.place!r}. Mời người dùng ghim điểm đó trên bản đồ."
                )
            if spot.label == pinned:
                return f"Người dùng đã tự ghim chỗ ở {spot.label}, dùng vùng đang xem.", None
            event = {
                "type": "pin",
                "label": spot.label,
                "lat": spot.lat,
                "lng": spot.lng,
                "radius_m": wanted.radius_m,
            }
            return f"Đã đưa bản đồ tới {spot.label}, chờ người dùng ghim vị trí.", event

        if name == "search_places":
            criteria = Criteria.model_validate(arguments)
            result = await search_by_criteria(
                session, area, criteria, taste=taste, by_rating=by_rating
            )
            places = [
                _match_data(refs.add(str(m.place.id), m.place.name), m) for m in result.matches
            ]
            content = {
                "radius_m": result.radius_m,
                "total": result.total,
                "notes": result.notes,
                "places": places,
            }
            event = {"type": "places", "result": result.model_dump(mode="json")}
            return json.dumps(content, ensure_ascii=False), event

        if name == "top_places":
            wanted = TopAsk.model_validate(arguments)
            if wanted.scope == "ha_noi":
                where, label = None, "cả Hà Nội"
            elif wanted.scope == "dang_xem":
                where, label = area, "vùng đang xem"
            else:
                label, where = DISTRICTS[wanted.scope]
            days = PERIODS[wanted.period]
            skip = taste.hidden if taste else set()
            entries = await ranking(
                session, wanted.group, days, where, limit=TOP_IN_CHAT + len(skip)
            )
            entries = [e for e in entries if e.place.id not in skip][:TOP_IN_CHAT]
            content = {
                "days": days,
                "scope": label,
                "places": [
                    {
                        **_place_data(refs.add(str(e.place.id), e.place.name), e.place),
                        "interest_score": e.score,
                        "views": e.views,
                        "directions": e.directions,
                        "good_reviews": e.good_reviews,
                    }
                    for e in entries
                ],
            }
            event = {"type": "top", **wanted.model_dump(), "count": len(entries)}
            return json.dumps(content, ensure_ascii=False), event

        if name == "get_place_detail":
            ref = DetailInput.model_validate(arguments).ref
            entry = refs.get(ref)
            if entry is None:
                raise ToolError(f"Không có quán mã {ref}")
            row = (
                await session.execute(
                    select(*columns(week_minute())).where(Place.id == uuid.UUID(entry[0]))
                )
            ).first()
            if row is None:
                raise ToolError("Quán không còn trong dữ liệu")
            place = to_out(row)
            content = {
                **_place_data(ref, place),
                "tags": place.tags,
                "cuisine": place.sub_tags,
                # Không gửi caption hay tên người đăng cho model.
                "recommended": _recommendations(place),
                # Ngày của nguồn, không phải ngày app lấy về.
                "source_date": place.source_date and place.source_date.isoformat(),
                "checked": bool(place.verified_at),
            }
            # Chỉ gửi khi quán ngừng kinh doanh: "status: open" dễ bị hiểu là đang mở cửa.
            if row.Place.status != "open":
                content["business_status"] = row.Place.status
            return json.dumps(content, ensure_ascii=False), None

        raise ToolError(f"Không có tool {name}")
    except ValidationError as error:
        details = "; ".join(e["msg"] for e in error.errors())
        raise ToolError(f"Đầu vào không hợp lệ: {details}") from error
