"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import type { Place } from "@/lib/api";
import {
  deleteConversation,
  getChatStatus,
  searchCriteria,
  streamChat,
  type ChatEvent,
  type RankedResult,
} from "@/lib/chatApi";
import { emptyCriteria, type Criteria } from "@/lib/criteria";
import type { Area } from "@/lib/geo";
import type { Question } from "@/lib/questions";
import { addResult } from "@/lib/suggestions";
import { CriteriaForm } from "./CriteriaForm";
import { QuestionCard } from "./QuestionCard";
import { ResultCards } from "./ResultCards";

type Item =
  | { kind: "user" | "bot" | "error"; text: string }
  | { kind: "form" }
  | { kind: "questions"; questions: Question[] }
  | { kind: "places"; result: RankedResult };

const GREETING = "Chào bạn, bạn cần thông tin gì?";
const EXAMPLES = ["Cafe yên tĩnh ngồi học gần đây", "Tối nay đi ăn lẩu, đang mở"];

type Props = {
  area: Area;
  selectedId: string | null;
  onPick: (place: Place) => void;
  /** Kết quả của lượt gần nhất, nhiều phần tử khi kế hoạch có nhiều chặng. */
  onResults: (results: RankedResult[]) => void;
};

export function ChatPanel({ area, selectedId, onPick, onResults }: Props) {
  const [items, setItems] = useState<Item[]>([]);
  const [criteria, setCriteria] = useState<Criteria | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const conversation = useRef<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const turnResults = useRef<RankedResult[]>([]);
  const status = useQuery({ queryKey: ["chat-status"], queryFn: getChatStatus });
  const enabled = status.data?.enabled ?? false;

  useEffect(() => {
    if (items.length) end.current?.scrollIntoView({ block: "end" });
  }, [items]);

  const push = (item: Item) => setItems((list) => [...list, item]);

  const appendText = (chunk: string) =>
    setItems((list) => {
      const last = list.at(-1);
      return last?.kind === "bot"
        ? [...list.slice(0, -1), { kind: "bot", text: last.text + chunk }]
        : [...list, { kind: "bot", text: chunk.trimStart() }];
    });

  const pinned = useRef<string | null>(null);

  const showResult = (result: RankedResult) => {
    setCriteria(result.criteria);
    push({ kind: "places", result });
    turnResults.current = addResult(turnResults.current, result);
    onResults(turnResults.current);
  };

  const showForm = (next: Criteria) => {
    setCriteria(next);
    push({ kind: "form" });
  };

  const handle = (event: ChatEvent) => {
    if (event.type === "conversation") conversation.current = event.id;
    else if (event.type === "text") appendText(event.text);
    // Màn cũ: người dùng tự ghim trên bản đồ của nó rồi trả lời, nên không đòi ghim lại chỗ đó.
    else if (event.type === "pin") pinned.current = event.label;
    else if (event.type === "questions") push({ kind: "questions", questions: event.questions });
    else if (event.type === "places") showResult(event.result);
    else if (event.type === "error") push({ kind: "error", text: event.message });
  };

  const run = async (task: (signal: AbortSignal) => Promise<void>) => {
    const controller = new AbortController();
    abort.current = controller;
    setBusy(true);
    try {
      await task(controller.signal);
    } catch (error) {
      if (!controller.signal.aborted) {
        const message =
          error instanceof TypeError ? "Không kết nối được máy chủ." : (error as Error).message;
        push({ kind: "error", text: message });
      }
    } finally {
      if (abort.current === controller) setBusy(false);
    }
  };

  const send = (message: string) => {
    if (!message.trim() || busy || !enabled) return;
    setText("");
    turnResults.current = [];
    push({ kind: "user", text: message.trim() });
    run((signal) =>
      streamChat(
        { message: message.trim(), area, criteria, pinned: pinned.current, conversationId: conversation.current },
        handle,
        signal,
      ),
    );
  };

  const search = (next: Criteria) => {
    setCriteria(next);
    turnResults.current = [];
    run(async () => showResult(await searchCriteria(area, next)));
  };

  const reset = () => {
    abort.current?.abort();
    abort.current = null;
    if (conversation.current) deleteConversation(conversation.current).catch(() => {});
    conversation.current = null;
    setItems([]);
    setCriteria(null);
    setBusy(false);
    turnResults.current = [];
    onResults([]);
  };

  const lastUser = items.findLastIndex((i) => i.kind === "user");
  const lastForm = items.findLastIndex((i) => i.kind === "form");

  return (
    <div className="flex min-h-full flex-col">
      <div className="flex-1 space-y-3 px-4 py-3">
        <p className="w-fit max-w-[90%] rounded-2xl bg-neutral-100 px-3 py-2 text-sm">
          {GREETING}
        </p>
        {status.isSuccess && !enabled && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
            Trò chuyện chưa được bật trên máy chủ. Bạn vẫn tìm được bằng bảng tiêu chí.
          </p>
        )}
        {items.length === 0 && (
          <div className="space-y-2 text-sm">
            {enabled && (
              <div className="flex flex-wrap gap-1.5">
                {EXAMPLES.map((example) => (
                  <button
                    key={example}
                    onClick={() => send(example)}
                    className="rounded-full border border-orange-600 px-3 py-1 text-orange-700"
                  >
                    {example}
                  </button>
                ))}
              </div>
            )}
            <div className="flex flex-wrap gap-x-3 text-xs text-neutral-500">
              {(["restaurant", "cafe"] as const).map((c) => (
                <button key={c} onClick={() => showForm(emptyCriteria(c))} className="underline">
                  Tự chọn tiêu chí {c === "cafe" ? "cafe" : "quán ăn"}
                </button>
              ))}
            </div>
          </div>
        )}

        {items.map((item, index) => {
          if (item.kind === "places") {
            const count = item.result.matches.length;
            return (
              <div key={index}>
                <ResultCards result={item.result} selectedId={selectedId} onPick={onPick} />
                <p className="hidden text-xs text-neutral-500 min-[1100px]:block">
                  {count
                    ? `Đã đưa ${count} quán lên bản đồ và danh sách bên phải.`
                    : "Không có quán nào khớp trong vùng này."}
                </p>
              </div>
            );
          }
          if (item.kind === "questions") {
            // Câu hỏi đã được trả lời thì ẩn: tin trả lời nhắc lại nội dung.
            return index > lastUser ? (
              <QuestionCard key={index} questions={item.questions} busy={busy} onSend={send} />
            ) : null;
          }
          if (item.kind === "form") {
            return index === lastForm && criteria ? (
              <CriteriaForm
                key={index}
                criteria={criteria}
                busy={busy}
                onChange={setCriteria}
                onSearch={search}
              />
            ) : null;
          }
          return (
            <p
              key={index}
              className={`w-fit max-w-[90%] rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap ${
                item.kind === "user"
                  ? "ml-auto bg-orange-600 text-white"
                  : item.kind === "error"
                    ? "bg-red-50 text-red-800"
                    : "bg-neutral-100"
              }`}
            >
              {item.kind === "bot" ? item.text.replaceAll("**", "") : item.text}
            </p>
          );
        })}
        {busy && <p className="text-sm text-neutral-500">Đang xử lý…</p>}
        <div ref={end} className="scroll-mb-28" />
      </div>

      <div className="sticky bottom-0 border-t border-neutral-100 bg-white px-4 py-2">
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            send(text);
          }}
        >
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={1000}
            disabled={!enabled}
            aria-label="Nhắn cho trợ lý"
            placeholder={enabled ? "Bạn muốn đi đâu?" : "Trò chuyện chưa bật"}
            className="min-w-0 flex-1 rounded-full border border-neutral-300 px-4 py-2 text-sm disabled:bg-neutral-50"
          />
          <button
            disabled={!enabled || busy || !text.trim()}
            className="rounded-full bg-orange-600 px-4 text-sm font-medium text-white disabled:opacity-40"
          >
            Gửi
          </button>
        </form>
        <div className="mt-1 flex justify-between gap-2 text-[11px] text-neutral-400">
          <span>
            Tin nhắn được gửi tới Claude (Anthropic)
            {status.data?.via && ` qua ${status.data.via}`} và lưu tối đa 180 ngày.
          </span>
          {items.length > 0 && (
            <button onClick={reset} className="shrink-0 underline">
              Xoá, bắt đầu lại
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
