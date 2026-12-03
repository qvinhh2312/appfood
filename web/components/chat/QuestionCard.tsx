"use client";

import { useState } from "react";
import { composeAnswers, toggle, type Question } from "@/lib/questions";

type Props = {
  questions: Question[];
  busy: boolean;
  onSend: (message: string) => void;
};

export function QuestionCard({ questions, busy, onSend }: Props) {
  const [picks, setPicks] = useState<string[][]>(() => questions.map(() => []));
  const answers = composeAnswers(questions, picks);

  return (
    <div className="space-y-3 rounded-xl border border-neutral-200 p-3">
      {questions.map((q, i) => (
        <fieldset key={q.question}>
          <legend className="text-sm font-medium">
            {q.question}
            {q.multi && <span className="font-normal text-neutral-500"> (chọn nhiều)</span>}
          </legend>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {q.options.map((option) => {
              const active = picks[i].includes(option);
              return (
                <button
                  key={option}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    setPicks((all) =>
                      all.map((p, j) => (j === i ? toggle(p, option, q.multi) : p)),
                    )
                  }
                  className={`rounded-full border px-2.5 py-1 text-sm ${
                    active
                      ? "border-orange-600 bg-orange-600 text-white"
                      : "border-neutral-200 bg-white"
                  }`}
                >
                  {option}
                </button>
              );
            })}
          </div>
        </fieldset>
      ))}
      <div className="flex gap-2">
        <button
          type="button"
          disabled={busy || !answers}
          onClick={() => onSend(answers)}
          className="rounded-lg bg-orange-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
        >
          Gửi trả lời
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => onSend([answers, "Gợi ý luôn giúp mình."].filter(Boolean).join("\n"))}
          className="rounded-lg px-3 py-2 text-sm text-neutral-600 underline disabled:opacity-40"
        >
          Gợi ý luôn
        </button>
      </div>
      <p className="text-xs text-neutral-500">Bạn cũng có thể gõ câu trả lời ở ô bên dưới.</p>
    </div>
  );
}
