export type Question = { question: string; options: string[]; multi: boolean };

const MAX_MESSAGE = 1000; // khớp giới hạn của API

/** Chọn hoặc bỏ một đáp án; câu một đáp án thì đáp án mới thay đáp án cũ. */
export function toggle(picked: string[], option: string, multi: boolean): string[] {
  if (picked.includes(option)) return picked.filter((o) => o !== option);
  return multi ? [...picked, option] : [option];
}

/** Ghép đáp án thành tin nhắn gửi trợ lý; câu chưa chọn thì bỏ qua. */
export function composeAnswers(questions: Question[], picks: string[][]): string {
  return questions
    .flatMap((q, i) => (picks[i]?.length ? [`${q.question} ${picks[i].join(", ")}`] : []))
    .join("\n")
    .slice(0, MAX_MESSAGE);
}
