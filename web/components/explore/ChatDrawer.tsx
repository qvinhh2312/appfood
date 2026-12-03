"use client";

import { ArrowLeft, Check, SendHorizontal, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { composeAnswers, toggle, type Question } from "@/lib/questions";
import type { Assistant } from "./useAssistant";

const EXAMPLES = ["Cafe rooftop ở hồ Gươm, bán kính 1km", "Tối nay đi ăn lẩu quanh Cầu Giấy"];

type Props = {
  open: boolean;
  side: boolean;
  /** null khi còn đang hỏi máy chủ xem trợ lý có bật không. */
  enabled: boolean | null;
  assistant: Assistant;
  resultCount: number;
  onOpenChange: (open: boolean) => void;
};

export function ChatDrawer({ open, side, enabled, assistant, resultCount, onOpenChange }: Props) {
  const { messages, questions, busy, send, restart } = assistant;
  const [text, setText] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [messages, questions, busy, open]);

  const idle = !busy && !questions.length;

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
        className="bg-card data-[vaul-drawer-direction=bottom]:h-[86dvh] data-[vaul-drawer-direction=bottom]:max-h-[86dvh] data-[vaul-drawer-direction=bottom]:rounded-t-[14px] data-[vaul-drawer-direction=right]:w-full data-[vaul-drawer-direction=right]:rounded-l-[14px] data-[vaul-drawer-direction=right]:sm:max-w-[420px]"
      >
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-2">
          <div className="min-w-0">
            <DrawerTitle className="font-heading text-2xl font-bold">Trợ lý ăn chơi</DrawerTitle>
            <DrawerDescription className="text-sm">Trả lời bằng AI, dựa trên dữ liệu quán đã nhập.</DrawerDescription>
          </div>
          <div className="flex shrink-0 items-center">
            {messages.length > 1 && (
              <Button variant="ghost" className="h-11 px-2 text-sm underline" onClick={restart}>
                Hỏi lại
              </Button>
            )}
            <DrawerClose asChild>
              <Button variant="ghost" className="size-11" aria-label="Đóng trợ lý">
                <X className="size-5" />
              </Button>
            </DrawerClose>
          </div>
        </div>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-3" aria-live="polite">
          {messages.map((m, i) => (
            <p
              key={i}
              role={m.from === "error" ? "alert" : undefined}
              className={`w-fit max-w-[88%] rounded-lg px-3 py-2 text-[15px] leading-relaxed whitespace-pre-line ${
                m.from === "me"
                  ? "ml-auto bg-primary text-primary-foreground"
                  : m.from === "error"
                    ? "border border-destructive text-destructive"
                    : "bg-muted"
              }`}
            >
              {m.text}
            </p>
          ))}
          {enabled === false && (
            <p role="alert" className="text-sm">
              Trợ lý chưa bật: máy chủ chưa chạy hoặc chưa có API key.
            </p>
          )}
          {messages.length === 1 && enabled && (
            <div className="flex flex-col items-start gap-2">
              {EXAMPLES.map((e) => (
                <Button key={e} variant="outline" className="h-auto min-h-11 px-3 py-2 text-left whitespace-normal" onClick={() => send(e)}>
                  {e}
                </Button>
              ))}
            </div>
          )}
          {busy && <p className="text-sm text-muted-foreground">Mình đang tìm, đợi chút…</p>}
          {!busy && questions.length > 0 && <Stepper key={messages.length} questions={questions} onDone={send} />}
          {idle && messages.length > 1 && (
            <DrawerClose asChild>
              <Button className="h-11 px-4">Xem {resultCount} quán trên bản đồ</Button>
            </DrawerClose>
          )}
          <div ref={end} />
        </div>
        <form
          className="flex gap-2 border-t border-border px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
          onSubmit={(e) => {
            e.preventDefault();
            if (busy || !enabled) return;
            setText("");
            send(text);
          }}
        >
          <Input value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} aria-label="Nhắn cho trợ lý" placeholder="Bạn muốn đi đâu?" className="h-11 text-base" />
          <Button type="submit" className="size-11 shrink-0" disabled={busy || !enabled || !text.trim()} aria-label="Gửi">
            <SendHorizontal className="size-5" />
          </Button>
        </form>
      </DrawerContent>
    </Drawer>
  );
}

/** Hỏi từng câu một: chạm đáp án là sang câu kế, câu chọn nhiều thì bấm "Tiếp". */
function Stepper({ questions, onDone }: { questions: Question[]; onDone: (message: string) => void }) {
  const [step, setStep] = useState(0);
  const [picks, setPicks] = useState<string[][]>(() => questions.map(() => []));
  const question = questions[step];
  const last = step === questions.length - 1;

  const finish = (all: string[][]) => onDone(composeAnswers(questions, all) || "Gợi ý luôn");
  const next = (all: string[][]) => (last ? finish(all) : setStep(step + 1));

  const choose = (option: string) => {
    const all = picks.map((p, i) => (i === step ? toggle(p, option, question.multi) : p));
    setPicks(all);
    if (!question.multi && all[step].length) next(all);
  };

  return (
    <div className="space-y-3 rounded-lg border border-border p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          Câu {step + 1}/{questions.length}
        </p>
        {step > 0 && (
          <Button variant="ghost" className="-my-2 h-11 gap-1 px-2" onClick={() => setStep(step - 1)}>
            <ArrowLeft className="size-4" /> Câu trước
          </Button>
        )}
      </div>
      <fieldset key={question.question}>
        <legend className="text-base font-semibold">
          {question.question}
          {question.multi && <span className="font-normal text-muted-foreground"> (chọn nhiều)</span>}
        </legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {question.options.map((option) => {
            const on = picks[step].includes(option);
            return (
              <Button
                key={option}
                type="button"
                variant={on ? "default" : "outline"}
                aria-pressed={on}
                className="h-auto min-h-11 gap-1.5 px-3 py-2 whitespace-normal"
                onClick={() => choose(option)}
              >
                {on && <Check aria-hidden className="size-4" />}
                {option}
              </Button>
            );
          })}
        </div>
      </fieldset>
      <div className="flex flex-wrap gap-2">
        {question.multi && (
          <Button className="h-11 px-4" disabled={!picks[step].length} onClick={() => next(picks)}>
            {last ? "Tìm quán" : "Tiếp"}
          </Button>
        )}
        <Button variant="ghost" className="h-11 px-3 underline" onClick={() => next(picks.map((p, i) => (i === step ? [] : p)))}>
          Bỏ qua câu này
        </Button>
        <Button variant="ghost" className="h-11 px-3 underline" onClick={() => finish(picks)}>
          Gợi ý luôn
        </Button>
      </div>
    </div>
  );
}
