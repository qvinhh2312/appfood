import { authHeaders, currentAccount, guestAbout, signedOutHere } from "./account";
import { API, type Place } from "./api";
import { taste } from "./me";
import type { Criteria } from "./criteria";
import type { ServiceKind } from "./intent";
import type { Area } from "./geo";
import type { Question } from "./questions";
import type { Group, Period } from "./top";
import { parseSse } from "./sse";

export type ScorePart = { key: string; label: string; value: number; weight: number };
export type Peers = { count: number; good: number; percent: number | null; tags: string[] };
export type Quality = {
  score: number;
  reviews: number;
  /** C: số đánh giá giả định ở mức trung bình. */
  prior_count: number;
  /** m: điểm trung bình toàn hệ thống. */
  mean: number;
  parts: { label: string; score: number; importance: number; reviews: number }[];
};
export type Match = {
  place: Place;
  score: number;
  breakdown: ScorePart[];
  matched: string[];
  missing: string[];
  guessed: string[];
  recommended: { label: string; sources: number }[];
  /** Lý do theo gu đã ghi nhớ. */
  because: string[];
  /** Đánh giá của người tick giống bạn; null khi bạn chưa tick đặc điểm nào. */
  peers: Peers | null;
  /** Điểm đánh giá theo từng tiêu chí; null khi quán chưa có đánh giá. */
  quality: Quality | null;
};
export type RankedResult = {
  search_id?: string | null;
  criteria: Criteria;
  radius_m: number;
  total: number;
  matches: Match[];
  notes: string[];
};
/** Trợ lý vừa xem bảng xếp hạng theo bộ lọc này. */
export type TopAsk = { group: Group; period: Period; scope: string };
export type ChatEvent =
  | { type: "conversation"; id: string }
  | { type: "text"; text: string }
  | { type: "pin"; label: string; lat: number; lng: number; radius_m: number }
  | { type: "questions"; questions: Question[] }
  | { type: "places"; result: RankedResult }
  | ({ type: "top" } & TopAsk)
  | { type: "service"; kind: ServiceKind | "health" }
  | { type: "branches"; name: string }
  | { type: "error"; message: string }
  | { type: "done" };

const toArea = (area: Area) => ({ lat: area.lat, lng: area.lng, radius_m: area.radius });

async function failure(response: Response): Promise<Error> {
  const detail = (await response.json().catch(() => null))?.detail;
  return new Error(typeof detail === "string" ? detail : `Máy chủ báo lỗi ${response.status}`);
}

const postJson = (path: string, body: unknown, signal?: AbortSignal) =>
  fetch(`${API}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify(body),
    signal,
  });

/** Người đã đăng nhập thì máy chủ đọc hồ sơ; khách gửi điều họ tự kể, nếu có. */
function aboutGuest() {
  const about = currentAccount() ? null : guestAbout();
  if (!about || about.prefs?.personal === false) return null;
  const needs = Object.values(about.prefs ?? {}).some((v) => (Array.isArray(v) ? v.length : v));
  return about.age || about.gender || about.likes.length || about.note || needs ? about : null;
}

export async function getChatStatus(): Promise<{ enabled: boolean; via?: string | null }> {
  const response = await fetch(`${API}/chat/status`);
  if (!response.ok) throw await failure(response);
  return response.json();
}

export async function searchCriteria(area: Area, criteria: Criteria): Promise<RankedResult> {
  const response = await postJson("/search/criteria", { area: toArea(area), criteria, ...taste() });
  if (!response.ok) throw await failure(response);
  return response.json();
}

export async function streamChat(
  body: {
    message: string;
    area: Area;
    conversationId: string | null;
    criteria: Criteria | null;
    pinned: string | null;
    /** Tin này trả lời các câu vừa hỏi. */
    answering?: boolean;
    /** Mới trả lời một phần: tìm luôn, xếp theo điểm đánh giá. */
    partial?: boolean;
    /** Mã những nơi thẻ trong chat vừa bày, để trợ lý hiểu "nó", "chỗ đó". */
    shown?: string[];
  },
  onEvent: (event: ChatEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  const response = await postJson(
    "/chat",
    {
      message: body.message,
      area: toArea(body.area),
      conversation_id: body.conversationId,
      criteria: body.criteria,
      pinned: body.pinned,
      ...taste(),
      answering: body.answering ?? false,
      partial: body.partial ?? false,
      shown: body.shown ?? [],
      about: aboutGuest(),
    },
    signal,
  );
  if (response.status === 401) signedOutHere();
  if (!response.ok || !response.body) throw await failure(response);
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  let finished = false;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    const parsed = parseSse<ChatEvent>(buffer + value);
    buffer = parsed.rest;
    for (const event of parsed.events) {
      finished ||= event.type === "done" || event.type === "error";
      onEvent(event);
    }
  }
  if (!finished) throw new Error("Mất kết nối giữa chừng, bạn thử lại.");
}

export async function deleteConversation(id: string): Promise<void> {
  await fetch(`${API}/chat/${id}`, { method: "DELETE", headers: authHeaders() });
}
