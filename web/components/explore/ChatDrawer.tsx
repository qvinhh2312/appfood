"use client";

import { ArrowLeft, Check, ChevronDown, ChevronUp, MapPinned, SendHorizontal, SquarePen, Trophy, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { SavedSearch } from "@/lib/account";
import type { TopAsk } from "@/lib/chatApi";
import { readIntent, wantsNewPlace } from "@/lib/intent";
import { composeAnswers, shownAnswers, toggle, type Question } from "@/lib/questions";
import { BranchCard, InfoCard, ServiceCard, type CardActions } from "./Cards";
import { ChatHistory } from "./ChatHistory";
import type { Answering, Assistant } from "./useAssistant";

type View = "chat" | "history";
const VIEWS: [View, string][] = [
  ["chat", "Chat ngay"],
  ["history", "Lịch sử"],
];
/** Tin mới trượt vào một nhịp; tin mở lại từ lịch sử thì đứng yên. */
const ENTER = "animate-in fade-in slide-in-from-bottom-2 duration-200";

type Props = {
  open: boolean;
  side: boolean;
  width: number;
  /** Điện thoại: khung đang mở cao (gần hết màn) hay thấp (còn thấy bản đồ). */
  tall: boolean;
  onTall: (tall: boolean) => void;
  actions: CardActions;
  /** null khi còn đang hỏi máy chủ xem trợ lý có bật không. */
  enabled: boolean | null;
  assistant: Assistant;
  /** Số gợi ý đang hiện trong danh sách; null là chưa tìm lần nào. */
  found: number | null;
  /** Mở bảng xếp hạng với đúng bộ lọc trợ lý vừa xem. */
  onRanking: (asked: TopAsk) => void;
  /** Tìm lại những gì một lần hỏi cũ đã tìm, rồi xem trên bản đồ. */
  onReplay: (searches: SavedSearch[]) => Promise<void>;
  onSignIn: () => void;
  onOpenChange: (open: boolean) => void;
};

/** Bề ngang khung chat trên máy tính; màn hẹp thì thu lại để còn thấy bản đồ. */
export const chatWidth = (viewport: number) => (viewport >= 1200 ? 520 : 400);
/** Phần màn hình điện thoại khung chat chiếm khi để thấp. */
export const CHAT_LOW = 0.6;

/**
 * Khung trợ lý không khoá màn hình: vẫn kéo bản đồ, chọn quán, đổi bộ lọc trong lúc đang chat.
 */
export function ChatDrawer(props: Props) {
  return props.open ? <Panel {...props} /> : null;
}

/** Bàn phím ảo che mất bao nhiêu ở đáy, để ô gõ không chui xuống dưới. */
function useKeyboard(): number {
  const [covered, setCovered] = useState(0);
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const measure = () => setCovered(Math.max(0, Math.round(window.innerHeight - view.height - view.offsetTop)));
    view.addEventListener("resize", measure);
    view.addEventListener("scroll", measure);
    return () => {
      view.removeEventListener("resize", measure);
      view.removeEventListener("scroll", measure);
    };
  }, []);
  return covered;
}

function Panel({ open, side, width, tall, onTall, actions, enabled, assistant, found, onRanking, onReplay, onSignIn, onOpenChange }: Props) {
  const { messages, questions, optional, ranking, busy, seen, thread, send, enough, setCard, restart, resume, dropped } = assistant;
  const panel = useRef<HTMLElement>(null);
  const keyboard = useKeyboard();
  // Mở thì đưa focus vào khung, đóng thì trả về nút đã mở.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    panel.current?.focus({ preventScroll: true });
    return () => opener?.focus?.({ preventScroll: true });
  }, []);
  const [view, setView] = useState<View>("chat");
  /** Tin nào bấm "Tìm lại" mà không được. */
  const [failed, setFailed] = useState<number | null>(null);
  const [text, setText] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const reply = useRef<HTMLParagraphElement>(null);
  const detail = useRef<HTMLDivElement>(null);

  // Có gợi ý thì đưa lời giải thích lên đầu khung, đọc từ trên xuống; còn lại cuộn tới cuối.
  // Phần giải thích chỉ đi với lượt vừa hỏi, không dán vào cuộc cũ mở lại.
  const live = messages.length > seen;
  const settled = !busy && (!questions.length || optional);
  const explained = settled && found !== null && live;
  const fresh = !messages.length && !busy;
  useEffect(() => {
    if (view !== "chat" || fresh) return;
    // Thẻ nói kỹ về một nơi thì đọc từ câu vừa hỏi xuống, không nhảy tới đáy thẻ.
    if (messages.at(-1)?.card?.type === "info") detail.current?.scrollIntoView({ block: "start" });
    else if (explained) reply.current?.scrollIntoView({ block: "start" });
    else end.current?.scrollIntoView({ block: "nearest" });
  }, [messages, questions, busy, open, explained, view, fresh]);

  const asking = !busy && questions.length > 0;

  const usable = !busy && (enabled || !!readIntent(text) || wantsNewPlace(text));

  return (
    <section
      ref={panel}
      role="dialog"
      aria-modal="false"
      aria-label="Trợ lý ăn chơi"
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation();
        onOpenChange(false);
      }}
      className={`fixed z-50 flex animate-in flex-col overflow-hidden border border-border bg-card shadow-2xl outline-none duration-250 ease-out fade-in ${
        side ? "top-3 right-3 bottom-3 rounded-3xl slide-in-from-right-8" : "inset-x-0 rounded-t-3xl slide-in-from-bottom-16 transition-[height] duration-250"
      }`}
      style={side ? { width } : { bottom: keyboard, height: keyboard ? `calc(100dvh - ${keyboard + 8}px)` : `${(tall ? 0.92 : CHAT_LOW) * 100}dvh` }}
    >
        <div className="space-y-2 border-b border-border px-4 pt-2 pb-3">
          <div className="flex items-center justify-between gap-1">
            <h2 className="font-heading min-w-0 text-xl leading-[1.35] font-bold uppercase">Trợ lý ăn chơi</h2>
            <div className="flex shrink-0 items-center">
              {messages.length > 0 && (
                <Button
                  variant="ghost"
                  className="size-11"
                  aria-label="Chat mới"
                  title="Chat mới"
                  onClick={() => {
                    restart();
                    setView("chat");
                  }}
                >
                  <SquarePen className="size-5" />
                </Button>
              )}
              {!side && (
                <Button variant="ghost" className="size-11" aria-label={tall ? "Thu thấp khung chat để xem bản đồ" : "Phóng cao khung chat"} onClick={() => onTall(!tall)}>
                  {tall ? <ChevronDown className="size-5" /> : <ChevronUp className="size-5" />}
                </Button>
              )}
              <Button variant="ghost" className="size-11" aria-label="Đóng trợ lý" onClick={() => onOpenChange(false)}>
                <X className="size-5" />
              </Button>
            </div>
          </div>
          <div role="tablist" aria-label="Trợ lý" className="relative grid grid-cols-2 rounded-full bg-muted p-1">
            <span
              aria-hidden
              className={`absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-full bg-primary shadow-sm transition-transform duration-250 ease-out ${view === "history" ? "translate-x-full" : ""}`}
            />
            {VIEWS.map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={view === key}
                onClick={() => setView(key)}
                className={`relative h-11 rounded-full text-base font-semibold ${view === key ? "text-primary-foreground" : "text-foreground"}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div
          key={`${view}-${thread}`}
          role="tabpanel"
          className="min-h-0 flex-1 animate-in overflow-y-auto overscroll-contain px-4 py-3 duration-200 fade-in"
          aria-live="polite"
        >
          {view === "history" ? (
            <ChatHistory
              onSignIn={onSignIn}
              onRemoved={dropped}
              onOpen={(found) => {
                resume(found);
                setView("chat");
              }}
            />
          ) : fresh ? (
            <div className="flex min-h-full flex-col items-center justify-center gap-3 text-center">
              <h3 className="font-heading max-w-xs animate-in text-2xl font-bold duration-300 fade-in slide-in-from-bottom-3">Chào bạn, hôm nay mình đi đâu nhỉ?</h3>
              {enabled === false && (
                <p role="alert" className="text-sm text-pretty">
                  Phần trò chuyện chưa bật, nhưng mình vẫn tìm được cây xăng, hiệu thuốc và chỉ đường cho bạn.
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {messages.map((m, i) => (
                <div key={i} ref={messages[i + 1]?.card?.type === "info" && i === messages.length - 2 ? detail : undefined} className={`space-y-2 ${i >= seen ? ENTER : ""}`}>
                  {m.text && (
                    <p
                      ref={m.from === "bot" && i === messages.length - 1 ? reply : undefined}
                      role={m.from === "error" ? "alert" : undefined}
                      className={`w-fit max-w-[88%] rounded-lg px-3 py-2 text-base leading-relaxed break-words whitespace-pre-line ${
                        m.from === "me"
                          ? "ml-auto bg-primary text-primary-foreground"
                          : m.from === "error"
                            ? "border border-destructive text-destructive"
                            : "bg-muted"
                      }`}
                    >
                      {m.text.replace(/\n{3,}/g, "\n\n")}
                    </p>
                  )}
                  {m.card?.type === "service" && <ServiceCard state={m.card} actions={actions} onChange={(next) => setCard(i, next)} />}
                  {m.card?.type === "info" && <InfoCard state={m.card} actions={actions} onChange={(next) => setCard(i, next)} />}
                  {m.card?.type === "branches" && (
                    <BranchCard state={m.card} actions={actions} onChange={(next) => setCard(i, next)} onAsk={() => void send(m.asked ?? "", true)} />
                  )}
                  {m.searches && (
                    <div className="space-y-1 rounded-lg border border-border p-3 text-sm">
                      <p>Đã gợi ý: {m.searches.flatMap((s) => s.names).join(", ") || "không quán nào"}</p>
                      <Button
                        variant="outline"
                        className="h-11 gap-2"
                        onClick={() => {
                          setFailed(null);
                          onReplay(m.searches!).catch(() => setFailed(i));
                        }}
                      >
                        <MapPinned aria-hidden className="size-4" /> Tìm lại trên bản đồ
                      </Button>
                      {failed === i && (
                        <p role="alert" className="text-destructive">
                          Mình chưa tìm lại được, bạn bấm lần nữa nha.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              ))}
              {!busy && ranking && (
                <Button className={`enamel h-12 gap-2 px-4 text-base font-semibold ${ENTER}`} onClick={() => onRanking(ranking)}>
                  <Trophy aria-hidden className="size-5" /> Mở bảng xếp hạng
                </Button>
              )}
              {busy && <Typing />}
              {asking && (
                <div className={ENTER}>
                  <Stepper key={`${thread}-${messages.length}`} questions={questions} optional={optional} onDone={(message, answer) => void send(message, true, answer)} onEnough={enough} />
                </div>
              )}
              <div ref={end} />
            </div>
          )}
        </div>
        {/* Gợi ý chỉ nằm ở danh sách; điện thoại cần một nút luôn thấy được để ra đó. */}
        {!side && view === "chat" && explained && (
          <div className={`px-4 pt-2 ${ENTER}`}>
            <Button className="h-12 w-full text-base" onClick={() => onOpenChange(false)}>
              {found ? `Xem ${found} quán gợi ý` : "Đóng chat, xem lựa chọn khác"}
            </Button>
          </div>
        )}
        {/* Đang trả lời câu hỏi thì ô gõ nằm ngay trong câu hỏi, tránh gửi nhầm làm mất đáp án. */}
        <form
          hidden={view !== "chat" || asking}
          className="flex gap-2 border-t border-border px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] [&[hidden]]:hidden"
          onSubmit={(e) => {
            e.preventDefault();
            if (!usable) return;
            setText("");
            send(text);
          }}
        >
          <Input value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} aria-label="Nhắn cho trợ lý" placeholder="Kể mình nghe bạn muốn gì…" className="h-11 text-base" />
          <Button type="submit" className="size-11 shrink-0" disabled={!usable || !text.trim()} aria-label="Gửi">
            <SendHorizontal className="size-5" />
          </Button>
        </form>
    </section>
  );
}

/** Trợ lý đang soạn: ba chấm nhấp nháy lệch nhịp. */
function Typing() {
  return (
    <p role="status" className="flex w-fit items-center gap-1.5 rounded-lg bg-muted px-3 py-3">
      <span className="sr-only">Đợi mình chút nha…</span>
      {[0, 1, 2].map((n) => (
        <span key={n} aria-hidden className="typing-dot size-2 rounded-full bg-muted-foreground" style={{ animationDelay: `${n * 160}ms` }} />
      ))}
    </p>
  );
}

type StepperProps = {
  questions: Question[];
  /** Đã có gợi ý, câu hỏi chỉ để lọc thêm. */
  optional: boolean;
  onDone: (message: string, answer: Answering) => void;
  onEnough: () => void;
};

/** Hỏi từng câu một: tick một hay nhiều đáp án, gõ thêm nếu muốn, rồi bấm "Tiếp". */
function Stepper({ questions, optional, onDone, onEnough }: StepperProps) {
  const [step, setStep] = useState(0);
  const [picks, setPicks] = useState<string[][]>(() => questions.map(() => []));
  const [notes, setNotes] = useState<string[]>(() => questions.map(() => ""));
  const question = questions[step];
  const last = step === questions.length - 1;
  const answered = picks[step].length > 0 || notes[step].trim() !== "";

  /** Gửi những gì đã trả lời; còn câu trống thì trợ lý gợi ý luôn rồi mời bổ sung. */
  const done = (chosen: string[][], typed: string[]) => {
    const message = composeAnswers(questions, chosen, typed);
    if (!message && optional) return onEnough();
    const rest = questions.filter((_, i) => !chosen[i].length && !typed[i].trim());
    onDone(message || "Gợi ý luôn", { rest, shown: shownAnswers(chosen, typed) || "Gợi ý luôn" });
  };
  const finish = () => done(picks, notes);
  const next = () => (last ? finish() : setStep(step + 1));
  const skip = () => {
    const nextPicks = picks.map((p, i) => (i === step ? [] : p));
    const nextNotes = notes.map((n, i) => (i === step ? "" : n));
    setPicks(nextPicks);
    setNotes(nextNotes);
    if (last) done(nextPicks, nextNotes);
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
        <p className="text-sm text-muted-foreground">Chọn một hay nhiều đều được.</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {question.options.map((option) => {
            const on = picks[step].includes(option);
            return (
              <Button
                key={option}
                type="button"
                variant={on ? "default" : "outline"}
                aria-pressed={on}
                className="h-auto min-h-11 min-w-11 gap-1.5 px-3 py-2 whitespace-normal"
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
        {last ? (optional ? "Lọc lại giúp mình" : "Tìm quán") : "Tiếp"}
      </Button>
      <div className="flex flex-wrap justify-between gap-2">
        <Button type="button" variant="ghost" className="h-11 px-2 underline" onClick={skip}>
          Bỏ qua câu này
        </Button>
        <Button type="button" variant="ghost" className="h-11 px-2 underline" onClick={optional && !picks.some((p) => p.length) && !notes.some((n) => n.trim()) ? onEnough : finish}>
          {optional && !picks.some((p) => p.length) && !notes.some((n) => n.trim()) ? "Vậy được rồi" : "Gợi ý luôn"}
        </Button>
      </div>
    </form>
  );
}
