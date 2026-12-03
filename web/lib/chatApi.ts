import { API, type Place } from "./api";
import { deviceId } from "./me";
import type { Criteria } from "./criteria";
import type { Area } from "./geo";
import type { Question } from "./questions";
import { parseSse } from "./sse";

export type ScorePart = { key: string; label: string; value: number; weight: number };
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
};
export type RankedResult = {
  criteria: Criteria;
  radius_m: number;
  total: number;
  matches: Match[];
  notes: string[];
};
export type ChatEvent =
  | { type: "conversation"; id: string }
  | { type: "text"; text: string }
  | { type: "pin"; label: string; lat: number; lng: number; radius_m: number }
  | { type: "questions"; questions: Question[] }
  | { type: "places"; result: RankedResult }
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
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });

export async function getChatStatus(): Promise<{ enabled: boolean; via?: string | null }> {
  const response = await fetch(`${API}/chat/status`);
  if (!response.ok) throw await failure(response);
  return response.json();
}

export async function searchCriteria(area: Area, criteria: Criteria): Promise<RankedResult> {
  const response = await postJson("/search/criteria", { area: toArea(area), criteria, device: deviceId() });
  if (!response.ok) throw await failure(response);
  return response.json();
}

export async function streamChat(
  body: { message: string; area: Area; conversationId: string | null; criteria: Criteria | null; pinned: string | null },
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
      device: deviceId(),
    },
    signal,
  );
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
  await fetch(`${API}/chat/${id}`, { method: "DELETE" });
}
