import type { Match, RankedResult } from "./chatApi";

export type Suggestion = {
  rank: number;
  /** Chặng trong kế hoạch, đếm từ 0. */
  stage: number;
  match: Match;
};

/** Gộp kết quả của một lượt hỏi, đánh số liên tục để khớp giữa bản đồ và danh sách. */
export function toSuggestions(results: RankedResult[]): Suggestion[] {
  const seen = new Set<string>();
  const list: Suggestion[] = [];
  results.forEach((result, stage) => {
    for (const match of result.matches) {
      if (seen.has(match.place.id)) continue;
      seen.add(match.place.id);
      list.push({ rank: list.length + 1, stage, match });
    }
  });
  return list;
}

const slot = ({ criteria }: RankedResult) =>
  [criteria.category, criteria.arrive_date, criteria.arrive_at].join();

/** Tìm lại cho cùng một chặng (cùng loại, cùng giờ đến) thì thay kết quả cũ, không thêm chặng. */
export function addResult(results: RankedResult[], next: RankedResult): RankedResult[] {
  return [...results.filter((r) => slot(r) !== slot(next)), next];
}

/** "Khớp 2/3", hoặc rỗng khi không chọn tiêu chí nào. */
export function matchText({ matched, missing }: Match): string {
  const wanted = matched.length + missing.length;
  return wanted ? `Khớp ${matched.length}/${wanted}` : "";
}

export function arrivalText(arriveAt?: string | null, arriveDate?: string | null): string {
  const [, month, day] = arriveDate?.split("-") ?? [];
  return [arriveAt && `lúc ${arriveAt}`, day && `ngày ${day}/${month}`].filter(Boolean).join(" ");
}
