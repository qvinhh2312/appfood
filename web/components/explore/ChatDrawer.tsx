"use client";

import { ArrowLeft, Check, SendHorizontal, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { composeAnswers, toggle, type Question } from "@/lib/questions";
import type { Row } from "@/lib/explore";
import { KINDS } from "./kinds";
import type { Assistant } from "./useAssistant";

const EXAMPLES = ["Cafe rooftop ở hồ Gươm, bán kính 1km", "Tối nay đi ăn lẩu quanh Cầu Giấy"];

type Props = {
  open: boolean;
  side: boolean;
  /** null khi còn đang hỏi máy chủ xem trợ lý có bật không. */
  enabled: boolean | null;
  assistant: Assistant;
  /** Gợi ý đang hiện trong danh sách; rỗng là chưa có. */
  picks: Row[];
  onPlace: (id: string) => void;
  onOpenChange: (open: boolean) => void;
};

export function ChatDrawer({ open, side, enabled, assistant, picks, onPlace, onOpenChange }: Props) {
  const { messages, questions, busy, send, restart } = assistant;
  const [text, setText] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const reply = useRef<HTMLParagraphElement>(null);
  const opener = useRef<HTMLElement | null>(null);

  // Có gợi ý thì đưa lời giải thích lên đầu khung, đọc từ trên xuống; còn lại cuộn tới cuối.
  const explained = !busy && !questions.length && picks.length > 0 && messages.length > 1;
  useEffect(() => {
    if (explained) reply.current?.scrollIntoView({ block: "start" });
    else end.current?.scrollIntoView({ block: "nearest" });
  }, [messages, questions, busy, open, explained]);

  const asking = !busy && questions.length > 0;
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
              ref={m.from === "bot" && i === messages.length - 1 ? reply : undefined}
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
          {asking && <Stepper key={messages.length} questions={questions} onDone={send} />}
          {idle && messages.length > 1 && picks.length > 0 && (
            <section aria-label="Vì sao gợi ý" className="space-y-1 rounded-lg border border-border p-3">
              <h3 className="font-heading text-lg font-semibold">Vì sao mình gợi ý mấy quán này</h3>
              <ol>
                {picks.slice(0, 5).map((row) => (
                  <li key={row.id} className="border-t border-border first:border-t-0">
                    <button type="button" onClick={() => onPlace(row.id)} className="flex min-h-11 w-full gap-3 py-2 text-left hover:bg-muted">
                      <span className={`enamel font-heading flex size-8 shrink-0 items-center justify-center text-lg font-bold ${KINDS[row.kind].plate}`}>{row.rank}</span>
                      <span className="min-w-0 flex-1 text-sm">
                        <span className="font-heading block truncate text-lg leading-snug font-semibold">{row.name}</span>
                        <span className="block text-pretty">{row.why}</span>
                        {row.missed.length > 0 && <span className="block text-muted-foreground">Chưa thấy: {row.missed.join(", ")}</span>}
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
              <DrawerClose asChild>
                <Button className="h-12 w-full text-base">Xem danh sách {picks.length} quán</Button>
              </DrawerClose>
            </section>
          )}
          <div ref={end} />
        </div>
        {/* Đang trả lời câu hỏi thì ô gõ nằm ngay trong câu hỏi, tránh gửi nhầm làm mất đáp án. */}
        <form
          hidden={asking}
          className="flex gap-2 border-t border-border px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] [&[hidden]]:hidden"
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

/** Hỏi từng câu một: tick một hay nhiều đáp án, gõ thêm nếu muốn, rồi bấm "Tiếp". */
function Stepper({ questions, onDone }: { questions: Question[]; onDone: (message: string) => void }) {
  const [step, setStep] = useState(0);
  const [picks, setPicks] = useState<string[][]>(() => questions.map(() => []));
  const [notes, setNotes] = useState<string[]>(() => questions.map(() => ""));
  const question = questions[step];
  const last = step === questions.length - 1;
  const answered = picks[step].length > 0 || notes[step].trim() !== "";

  const finish = () => onDone(composeAnswers(questions, picks, notes) || "Gợi ý luôn");
  const next = () => (last ? finish() : setStep(step + 1));
  const skip = () => {
    const nextPicks = picks.map((p, i) => (i === step ? [] : p));
    const nextNotes = notes.map((n, i) => (i === step ? "" : n));
    setPicks(nextPicks);
    setNotes(nextNotes);
    if (last) onDone(composeAnswers(questions, nextPicks, nextNotes) || "Gợi ý luôn");
    else setStep(step + 1);
  };

  return (
    <form
      className="space-y-3 rounded-lg border border-border p-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (answered) next();
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          Câu {step + 1}/{questions.length}
        </p>
        {step > 0 && (
          <Button type="button" variant="ghost" className="-my-2 h-11 gap-1 px-2" onClick={() => setStep(step - 1)}>
            <ArrowLeft className="size-4" /> Câu trước
          </Button>
        )}
      </div>
      <fieldset key={question.question}>
        <legend className="text-base font-semibold">{question.question}</legend>
        <p className="text-sm text-muted-foreground">Chọn một hoặc nhiều.</p>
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
                onClick={() => setPicks(picks.map((p, i) => (i === step ? toggle(p, option) : p)))}
              >
                {on && <Check aria-hidden className="size-4" />}
                {option}
              </Button>
            );
          })}
        </div>
      </fieldset>
      <label className="block space-y-1 text-sm font-semibold">
        Ý khác hoặc nói rõ hơn
        <Input
          value={notes[step]}
          onChange={(e) => setNotes(notes.map((n, i) => (i === step ? e.target.value : n)))}
          maxLength={200}
          placeholder="Ví dụ: có chỗ đỗ ô tô"
          className="h-11 text-base font-normal"
        />
      </label>
      <Button type="submit" className="h-12 w-full text-base" disabled={!answered}>
        {last ? "Tìm quán" : "Tiếp"}
      </Button>
      <div className="flex flex-wrap justify-between gap-2">
        <Button type="button" variant="ghost" className="h-11 px-2 underline" onClick={skip}>
          Bỏ qua câu này
        </Button>
        <Button type="button" variant="ghost" className="h-11 px-2 underline" onClick={finish}>
          Gợi ý luôn
        </Button>
      </div>
    </form>
  );
}
