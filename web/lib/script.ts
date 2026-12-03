/** Trợ lý theo kịch bản cho bản mẫu giao diện: hỏi sát nhu cầu, ghi đáp án vào phiếu. */
import { DISHES, fold, type Kind } from "./explore.ts";
import type { Question } from "./questions.ts";

export type Reply = {
  text: string;
  kinds?: Kind[];
  wishes: string[];
  questions: Question[];
};

const q = (question: string, options: string[], multi = false): Question => ({
  question,
  options,
  multi,
});

const FOOD = /\b(an|lau|pho|bun|com|oc|doi|nhau)\b/;
const CAFE = /\b(cafe|ca phe|tra|hoc|lam viec|uong)\b/;

export function reply(message: string): Reply {
  const folded = fold(message);
  const dishes = DISHES.filter((d) => new RegExp(`\\b${fold(d)}\\b`).test(folded));
  if (CAFE.test(folded) && !dishes.length) {
    const study = /\b(hoc|lam viec)\b/.test(folded);
    return {
      text: "Cafe thì mình hỏi thêm chút nhé.",
      kinds: ["cafe"],
      wishes: study ? ["Ngồi học"] : [],
      questions: [
        ...(study ? [] : [q("Bạn đến để làm gì?", ["Ngồi học", "Hẹn hò", "Tụ tập"])]),
        q("Không gian thế nào?", ["Yên tĩnh", "Sân vườn", "Sôi động"]),
        q("Cần thêm gì?", ["Nhiều ổ cắm", "Chỗ để xe", "Mở khuya"], true),
      ],
    };
  }
  if (dishes.length || FOOD.test(folded)) {
    return {
      text: dishes.length ? `${dishes.join(", ")} nghe ngon đấy.` : "Đi ăn thôi.",
      kinds: ["restaurant"],
      wishes: dishes,
      questions: [
        ...(dishes.length ? [] : [q("Thèm món gì?", DISHES)]),
        q("Đi mấy người?", ["Một mình", "Hai người", "Nhóm 3 đến 5"]),
        q("Mỗi người khoảng bao nhiêu?", ["Dưới 50k", "50k đến 150k", "Trên 150k"]),
        q("Không khí?", ["Vỉa hè", "Ấm cúng", "Máy lạnh"]),
      ],
    };
  }
  return {
    text: "Bạn đang muốn đi ăn hay đi cafe?",
    wishes: [],
    questions: [q("Chọn giúp mình", ["Đi ăn", "Đi cafe"])],
  };
}
