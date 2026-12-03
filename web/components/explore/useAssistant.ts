"use client";

import { useRef, useState } from "react";
import { deleteConversation, streamChat, type ChatEvent, type RankedResult } from "@/lib/chatApi";
import type { Criteria } from "@/lib/criteria";
import type { Area as Circle } from "@/lib/geo";
import type { Question } from "@/lib/questions";
import { addResult } from "@/lib/suggestions";

export type Message = { from: "me" | "bot" | "error"; text: string };

const GREETING: Message = { from: "bot", text: "Chào bạn, bạn cần thông tin gì?" };

type Options = {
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
export function useAssistant({ circle, criteria, pinned, onPin, onResults }: Options) {
  const [messages, setMessages] = useState<Message[]>([GREETING]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [busy, setBusy] = useState(false);
  const conversation = useRef<string | null>(null);
  const abort = useRef<AbortController | null>(null);

  const send = async (text: string) => {
    const message = text.trim();
    if (!message || busy) return;
    const controller = new AbortController();
    abort.current = controller;
    setBusy(true);
    setQuestions([]);
    setMessages((list) => [...list, { from: "me", text: message }]);
    let results: RankedResult[] = [];
    let writing = false;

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
      else if (event.type === "questions") setQuestions(event.questions);
      else if (event.type === "places") {
        results = addResult(results, event.result);
        onResults(results);
      } else if (event.type === "error") {
        setMessages((list) => [...list, { from: "error", text: event.message }]);
      }
    };

    try {
      await streamChat({ message, area: circle, criteria, pinned, conversationId: conversation.current }, handle, controller.signal);
    } catch (error) {
      if (!controller.signal.aborted) {
        const reason = error instanceof TypeError ? "Không kết nối được máy chủ." : (error as Error).message;
        setMessages((list) => [...list, { from: "error", text: reason }]);
      }
    } finally {
      if (abort.current === controller) setBusy(false);
    }
  };

  const restart = () => {
    abort.current?.abort();
    abort.current = null;
    if (conversation.current) deleteConversation(conversation.current).catch(() => {});
    conversation.current = null;
    setMessages([GREETING]);
    setQuestions([]);
    setBusy(false);
  };

  return { messages, questions, busy, send, restart };
}

export type Assistant = ReturnType<typeof useAssistant>;
