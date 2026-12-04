export type Question = { question: string; options: string[]; multi: boolean };

const MAX_MESSAGE = 1000; // khớp giới hạn của API

/** Đáp án kiểu "sao cũng được" không đi chung với đáp án khác. */
const ALONE = /không (muốn nói|quan trọng)|(ai|nào|sao|gì) cũng được|không yêu cầu/i;

/** Chọn hoặc bỏ một đáp án. Câu nào cũng chọn được nhiều đáp án. */
export function toggle(picked: string[], option: string): string[] {
  if (picked.includes(option)) return picked.filter((o) => o !== option);
  if (ALONE.test(option)) return [option];
  return [...picked.filter((o) => !ALONE.test(o)), option];
}

/** Chữ hiện trong bong bóng của người dùng: chỉ đáp án, câu hỏi họ vừa đọc rồi. */
export function shownAnswers(picks: string[][], notes: string[] = []): string {
  return picks
    .map((picked, i) => [...picked, notes[i]?.trim()].filter(Boolean).join(", "))
    .filter(Boolean)
    .join("\n");
}

/** Ghép đáp án và ý gõ thêm thành tin nhắn gửi trợ lý; câu chưa trả lời thì bỏ qua. */
export function composeAnswers(questions: Question[], picks: string[][], notes: string[] = []): string {
  return questions
    .flatMap((q, i) => {
      const answer = [...(picks[i] ?? []), notes[i]?.trim()].filter(Boolean);
      return answer.length ? [`${q.question} ${answer.join(", ")}`] : [];
    })
    .join("\n")
    .slice(0, MAX_MESSAGE);
}
