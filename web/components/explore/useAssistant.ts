"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { currentAccount, type Conversation, type SavedSearch } from "@/lib/account";
import { deleteConversation, streamChat, type ChatEvent, type RankedResult, type TopAsk } from "@/lib/chatApi";
import type { Criteria } from "@/lib/criteria";
import type { LatLng } from "@/lib/distance";
import type { Area as Circle } from "@/lib/geo";
import { readIntent, type Intent } from "@/lib/intent";
import type { Question } from "@/lib/questions";
import { startRadius } from "@/lib/services";
import { addResult } from "@/lib/suggestions";
import type { CardState } from "./Cards";

export type Message = {
  from: "me" | "bot" | "error";
  text: string;
  /** Chỉ có ở cuộc mở lại từ lịch sử: những lần tìm để tìm lại trên bản đồ. */
  searches?: SavedSearch[];
  /** Thẻ làm việc ngay trong chat: tìm nơi cần gấp, chọn cơ sở để chỉ đường. */
  card?: CardState;
  /** Câu gốc của thẻ, để chuyển cho AI nếu thẻ không giúp được. */
  asked?: string;
  /** Lời mời bổ sung thông tin, không phải lời giải thích gợi ý. */
  invite?: boolean;
};

/** Lời đáp cho các câu đang hỏi; rest là những câu còn bỏ trống. */
export type Answering = { rest: Question[]; shown?: string };

const MORE = "Mình còn gợi ý được nhiều lắm. Nếu mấy chỗ này chưa hợp ý thì cho mình thêm chút thông tin nha, mình lọc đúng hơn cho bạn.";
const NONE_YET = "Với từng đó thì mình chưa thấy chỗ nào khớp hẳn. Bạn kể thêm chút nữa giúp mình nha.";

/** Ý định thành thẻ. Đã biết bạn đứng đâu thì tìm luôn. */
function cardFor(intent: Intent, me: LatLng | null): CardState {
  if (intent.type === "branches") return { type: "branches", name: intent.name, area: null };
  const kind = intent.urgent ? "hospital" : intent.kind;
  return { type: "service", kind, at: me, fromMe: !!me, radius: kind === "health" ? 2000 : startRadius(kind), widening: false };
}

type Options = {
  me: LatLng | null;
  circle: Circle;
  criteria: Criteria | null;
  /** Tên chỗ người dùng đã tự ghim quanh đó. */
  pinned: string | null;
  /** Trợ lý nhận ra tên chỗ: mời người dùng ghim. need là câu họ vừa nói. */
  onPin: (place: { label: string; lat: number; lng: number; radius_m: number }, need: string) => void;
  /** Kết quả của lượt đang chạy; nhiều phần tử khi kế hoạch có nhiều chặng. */
  onResults: (results: RankedResult[]) => void;
};

/** Cuộc trò chuyện với trợ lý thật (POST /chat, trả từng sự kiện). */
export function useAssistant({ me, circle, criteria, pinned, onPin, onResults }: Options) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  /** Đã có gợi ý rồi, các câu đang hỏi chỉ để lọc thêm, bỏ qua được. */
  const [optional, setOptional] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ranking, setRanking] = useState<TopAsk | null>(null);
  /** Số tin đã có sẵn khi mở lại cuộc cũ: chỉ tin mới hơn mới chạy hiệu ứng. */
  const [seen, setSeen] = useState(0);
  const [thread, setThread] = useState(0);
  const conversation = useRef<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const queries = useQueryClient();

  /** direct: bỏ qua luật đọc ý, đưa thẳng cho AI. answer: tin này trả lời các câu vừa hỏi. */
  const send = async (text: string, direct = false, answer?: Answering) => {
    const message = text.trim();
    if (!message || busy) return;
    // Hết xăng, ốm, xin đường: làm ngay trên máy, không chờ và không tốn lượt AI.
    const intent = direct || answer ? null : readIntent(message);
    const partial = !!answer?.rest.length;
    setOptional(false);
    if (intent) {
      setQuestions([]);
      setRanking(null);
      setMessages((list) => [...list, { from: "me", text: message }, { from: "bot", text: "", card: cardFor(intent, me), asked: message }]);
      return;
    }
    const controller = new AbortController();
    abort.current = controller;
    setBusy(true);
    setQuestions([]);
    setRanking(null);
    setMessages((list) => [...list, { from: "me", text: answer?.shown || message }]);
    let results: RankedResult[] = [];
    let writing = false;
    let card: CardState | null = null;
    let asked = false;
    let failed = false;

    const handle = (event: ChatEvent) => {
      if (controller.signal.aborted) return;
      if (event.type === "conversation") conversation.current = event.id;
      else if (event.type === "text") {
        const append = writing;
        writing = true;
        setMessages((list) => {
          const last = list[list.length - 1];
          return append && last.from === "bot"
            ? [...list.slice(0, -1), { from: "bot", text: last.text + event.text }]
            : [...list, { from: "bot", text: event.text.trimStart() }];
        });
      } else if (event.type === "pin") onPin(event, message);
      else if (event.type === "questions") {
        asked = true;
        setQuestions(event.questions);
      }
      else if (event.type === "top") setRanking(event);
      else if (event.type === "service") card = cardFor({ type: "service", kind: event.kind, urgent: false }, me);
      else if (event.type === "branches") card = cardFor({ type: "branches", name: event.name }, me);
      else if (event.type === "places") {
        results = addResult(results, event.result);
        onResults(results);
      } else if (event.type === "error") {
        failed = true;
        setMessages((list) => [...list, { from: "error", text: event.message }]);
      }
    };

    try {
      await streamChat({ message, area: circle, criteria, pinned, conversationId: conversation.current, answering: !!answer, partial }, handle, controller.signal);
    } catch (error) {
      failed = true;
      if (!controller.signal.aborted) {
        const reason = error instanceof TypeError ? "Mình chưa kết nối được máy chủ, bạn thử lại nha." : (error as Error).message;
        setMessages((list) => [...list, { from: "error", text: reason }]);
      }
    } finally {
      // Thẻ đứng sau câu trợ lý nói.
      const ready = card;
      if (ready && !controller.signal.aborted) setMessages((list) => [...list, { from: "bot", text: "", card: ready, asked: message }]);
      // Mới trả lời một phần: đã có quán xếp theo điểm, mời bổ sung rồi lọc lại.
      if (partial && !asked && !failed && results.length && !controller.signal.aborted) {
        const found = results.some((r) => r.matches.length);
        setMessages((list) => [...list, { from: "bot", text: found ? MORE : NONE_YET, invite: true }]);
        setQuestions(answer!.rest);
        setOptional(true);
      }
      if (abort.current === controller) setBusy(false);
      if (currentAccount()) void queries.invalidateQueries({ queryKey: ["history"] });
    }
  };

  const setCard = (index: number, card: CardState) => setMessages((list) => list.map((m, i) => (i === index ? { ...m, card } : m)));

  const show = (id: string | null, list: Message[]) => {
    abort.current?.abort();
    abort.current = null;
    conversation.current = id;
    setMessages(list);
    setSeen(list.length);
    setThread((n) => n + 1);
    setQuestions([]);
    setOptional(false);
    setRanking(null);
    setBusy(false);
  };

  /** Mở cuộc trò chuyện mới. Khách thì cuộc cũ bị xoá; có tài khoản thì nó nằm trong lịch sử. */
  const restart = () => {
    if (conversation.current && !currentAccount()) deleteConversation(conversation.current).catch(() => {});
    show(null, []);
  };

  /** Đổi người dùng: dọn màn hình, không xoá gì trên máy chủ. */
  const clear = () => show(null, []);

  const resume = (found: Conversation) => {
    const list: Message[] = found.items.map((item) => ({
      from: item.from,
      text: item.text || (item.questions?.map((q) => q.question).join("\n") ?? ""),
      searches: item.searches,
    }));
    if (!found.resumable) list.push({ from: "bot", text: "Chuyện này lâu rồi nè. Bạn nhắn tiếp thì mình bắt đầu lại, đoạn trên mình không nhớ nữa." });
    show(found.resumable ? found.id : null, list.filter((m) => m.text || m.searches));
    const last = found.items[found.items.length - 1];
    if (found.resumable && last) {
      setQuestions(last.questions ?? []);
      setRanking(last.top ?? null);
    }
  };

  /** Cuộc đang mở vừa bị xoá khỏi lịch sử. */
  const dropped = (id: string) => {
    if (conversation.current === id) clear();
  };

  /** Không muốn lọc thêm. */
  const enough = () => {
    setQuestions([]);
    setOptional(false);
  };

  return { messages, questions, optional, ranking, busy, seen, thread, send, enough, setCard, restart, clear, resume, dropped };
}

export type Assistant = ReturnType<typeof useAssistant>;
