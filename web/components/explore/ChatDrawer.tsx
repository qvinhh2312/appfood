"use client";

import { SendHorizontal, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import type { Kind } from "@/lib/explore";
import { composeAnswers, toggle, type Question } from "@/lib/questions";
import { reply } from "@/lib/script";

const EXAMPLES = ["Tối nay đi ăn lẩu", "Kiếm cafe ngồi học"];

export type Message = { from: "me" | "bot"; text: string };
export type Chat = { messages: Message[]; questions: Question[] };
export const NEW_CHAT: Chat = {
  messages: [{ from: "bot", text: "Chào bạn, bạn cần thông tin gì?" }],
  questions: [],
};

type Props = {
  open: boolean;
  side: boolean;
  chat: Chat;
  resultCount: number;
  onOpenChange: (open: boolean) => void;
  onChat: (chat: Chat) => void;
  /** Ghi điều vừa hiểu được vào phiếu. */
  onTicket: (kinds: Kind[] | undefined, wishes: string[]) => void;
};

export function ChatDrawer({ open, side, chat, resultCount, onOpenChange, onChat, onTicket }: Props) {
  const [text, setText] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [chat, open]);

  const send = (message: string) => {
    if (!message.trim()) return;
    setText("");
    const answer = reply(message);
    onTicket(answer.kinds, answer.wishes);
    onChat({
      messages: [...chat.messages, { from: "me", text: message.trim() }, { from: "bot", text: answer.text }],
      questions: answer.questions,
    });
  };

  // Đáp án chạm được ghi thẳng vào phiếu; không cần đoán lại từ câu chữ.
  const answer = (picks: string[]) => {
    const message = composeAnswers(chat.questions, chat.questions.map((q) => picks.filter((p) => q.options.includes(p))));
    if (picks.includes("Đi ăn") || picks.includes("Đi cafe")) return send(picks[0]);
    onTicket(undefined, picks);
    onChat({
      messages: [
        ...chat.messages,
        { from: "me", text: message || "Gợi ý luôn" },
        {
          from: "bot",
          text: picks.length
            ? "Mình ghi vào phiếu rồi. Ở từng quán có ghi điều hợp và điều chưa thấy."
            : "Ừ, mình để nguyên phiếu. Bạn xem quán ở danh sách nhé.",
        },
      ],
      questions: [],
    });
  };

  return (
    <Drawer autoFocus open={open} onOpenChange={onOpenChange} direction={side ? "right" : "bottom"} repositionInputs={false}>
      <DrawerContent
        // Không có DrawerTrigger nên tự nhớ nút đã mở để trả focus về.
        onOpenAutoFocus={() => {
          opener.current = document.activeElement as HTMLElement | null;
        }}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          opener.current?.focus();
        }}
        className="bg-card data-[vaul-drawer-direction=bottom]:h-[86dvh] data-[vaul-drawer-direction=bottom]:max-h-[86dvh] data-[vaul-drawer-direction=bottom]:rounded-t-[14px] data-[vaul-drawer-direction=right]:w-full data-[vaul-drawer-direction=right]:rounded-l-[14px] data-[vaul-drawer-direction=right]:sm:max-w-[420px]">
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-2">
          <div>
            <DrawerTitle className="font-heading text-2xl font-bold">Trợ lý ăn chơi</DrawerTitle>
            <DrawerDescription className="text-sm">Bản mẫu: trả lời theo kịch bản, chưa gọi AI.</DrawerDescription>
          </div>
          <DrawerClose asChild>
            <Button variant="ghost" className="size-11" aria-label="Đóng trợ lý">
              <X className="size-5" />
            </Button>
          </DrawerClose>
        </div>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-3" aria-live="polite">
          {chat.messages.map((m, i) => (
            <p
              key={i}
              className={`w-fit max-w-[88%] rounded-lg px-3 py-2 text-[15px] leading-relaxed whitespace-pre-line ${
                m.from === "me" ? "ml-auto bg-primary text-primary-foreground" : "bg-muted"
              }`}
            >
              {m.text}
            </p>
          ))}
          {chat.messages.length === 1 && (
            <div className="flex flex-wrap gap-2">
              {EXAMPLES.map((e) => (
                <Button key={e} variant="outline" className="h-11 px-3" onClick={() => send(e)}>
                  {e}
                </Button>
              ))}
            </div>
          )}
          {chat.questions.length > 0 && <Questions key={chat.messages.length} questions={chat.questions} onDone={answer} />}
          {!chat.questions.length && chat.messages.length > 1 && (
            <DrawerClose asChild>
              <Button className="h-11 px-4">Xem {resultCount} quán</Button>
            </DrawerClose>
          )}
          <div ref={end} />
        </div>
        <form
          className="flex gap-2 border-t border-border px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
          onSubmit={(e) => {
            e.preventDefault();
            send(text);
          }}
        >
          <Input value={text} onChange={(e) => setText(e.target.value)} maxLength={300} aria-label="Nhắn cho trợ lý" placeholder="Bạn muốn đi đâu?" className="h-11 text-base" />
          <Button type="submit" className="size-11 shrink-0" disabled={!text.trim()} aria-label="Gửi">
            <SendHorizontal className="size-5" />
          </Button>
        </form>
      </DrawerContent>
    </Drawer>
  );
}

function Questions({ questions, onDone }: { questions: Question[]; onDone: (picks: string[]) => void }) {
  const [picks, setPicks] = useState<string[][]>(() => questions.map(() => []));
  const all = picks.flat();
  return (
    <div className="space-y-3 rounded-lg border border-border p-3">
      {questions.map((q, i) => (
        <fieldset key={q.question}>
          <legend className="text-sm font-semibold">
            {q.question}
            {q.multi && <span className="font-normal text-muted-foreground"> (chọn nhiều)</span>}
          </legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {q.options.map((o) => (
              <Button
                key={o}
                type="button"
                variant={picks[i].includes(o) ? "default" : "outline"}
                aria-pressed={picks[i].includes(o)}
                className="h-11 px-3"
                onClick={() => setPicks((p) => p.map((x, j) => (j === i ? toggle(x, o, q.multi) : x)))}
              >
                {o}
              </Button>
            ))}
          </div>
        </fieldset>
      ))}
      <div className="flex gap-2">
        <Button className="h-11 px-4" disabled={!all.length} onClick={() => onDone(all)}>
          Ghi vào phiếu
        </Button>
        <Button variant="ghost" className="h-11 px-3 underline" onClick={() => onDone(all)}>
          Gợi ý luôn
        </Button>
      </div>
    </div>
  );
}
