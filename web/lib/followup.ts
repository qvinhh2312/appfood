/**
 * Câu nối tiếp sau một thẻ tìm nơi cần gấp: "có chắc nó mở không", "cây xăng bồ đề", "xa hơn đi".
 * Đọc ngay trên máy, từ đúng những nơi vừa liệt kê, để không tìm lại từ đầu hay hỏi lại bán kính.
 * Không chắc thì trả null.
 */
import { readIntent, type ServiceKind } from "./intent.ts";
import { WIDER } from "./services.ts";

export type Seen = { id: string; name: string; isOpen: boolean | null };
export type LastCard = {
  kind: ServiceKind | "health";
  radius: number;
  /** Nơi thẻ vừa tìm được, theo thứ tự đã bày. */
  places: Seen[];
  /** Nơi đang được nói tới, nếu câu trước đã chỉ đích danh. */
  focus: string | null;
};
export type Follow =
  | { type: "info"; ids: string[] }
  | { type: "radius"; radius: number }
  | { type: "severity"; kind: "hospital" | "pharmacy" };

const MAX_RADIUS = 20_000;
const SHORT = 80;

const fold = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/đ/g, "d").replace(/[^a-z0-9]+/g, " ").trim();

const set = (words: string) => new Set(words.split(" "));
/** Chữ chỉ loại nơi, không giúp biết là nơi nào. */
const GENERIC = set("cay tram xang dau hieu nha quay thuoc cua hang benh vien tien loi tap hoa sieu thi photobooth photo booth so chi nhanh co so quan");
/** Chữ của một câu hỏi lại, bỏ hết mà không còn gì thì câu đang nói về nơi vừa liệt kê. */
const ASKING = set(
  "co chac chan khong ko k hong chua con mo dong cua dang gio may gi la no do day dia chi o dau bao xa km met tin duoc cay that su ay kia nay cho noi cai ma vay the a ak nhi nhe nha oi minh toi ban thi lam hoat dong hay phan tram thong tin cu cho xem biet hoi di duong toi den ra dan",
);
const QUESTION = /(?<![a-z])(chac|mo|dong cua|dong chua|may gio|gio mo|hoat dong|dia chi|o dau|bao xa|may km|tin duoc|tin cay|phan tram|thong tin|chi tiet)(?![a-z])/;
const POINTING = /(?<![a-z])(no|do|day|ay|cho do|cho nay|cho kia|noi do|cai do)(?![a-z])/;
const DIRECTIONS = /(?<![a-z])(chi duong|dan duong|duong (di )?(toi|den|ra))(?![a-z])/;
const WIDEN = /(?<![a-z])(mo rong|rong hon|xa hon|tim xa|(cho|noi|cay|hieu|tram) (nao )?khac|con (cho|noi|cay|hieu|tram) nao)(?![a-z])/;
const KM = /(?<![a-z0-9])(\d{1,2}) ?(km|cay so)(?![a-z])/;
const DINING = /(?<![a-z])(cafe|ca phe|coffee|an gi|lau|pho|bun|nhau)(?![a-z])/;

const has = (text: string, phrase: string) => ` ${text} `.includes(` ${phrase} `);

/** Những nơi được gọi tên trong câu; khớp tên dài hơn thì bỏ các tên ngắn hơn. */
function named(text: string, places: Seen[]): Seen[] {
  const found = places
    .map((place) => {
      const words = fold(place.name).split(" ").filter((w) => !GENERIC.has(w));
      // Tên dài hay kèm số nhà, người dùng thường chỉ nhắc hai ba chữ đầu.
      const keys = [words.join(" "), words.slice(0, 3).join(" "), words.slice(0, 2).join(" ")];
      const key = keys.find((k) => k.length >= 4 && has(text, k));
      return key ? { place, size: key.length } : null;
    })
    .filter((m) => m !== null);
  const best = Math.max(0, ...found.map((m) => m.size));
  return found.filter((m) => m.size === best).map((m) => m.place);
}

export function followUp(message: string, last: LastCard, fresh: boolean): Follow | null {
  const text = fold(message);
  if (!text || text.length > SHORT || DINING.test(text)) return null;
  const intent = readIntent(message);
  const other = intent?.type === "service" && intent.kind !== last.kind && !(last.kind === "health");

  if (last.kind === "health") {
    if (!fresh) return null;
    if (/(?<![a-z])(nang|nghiem trong|du doi|di vien)(?![a-z])/.test(text)) return { type: "severity", kind: "hospital" };
    if (/(?<![a-z])(nhe|binh thuong|hoi thoi|so so)(?![a-z])/.test(text)) return { type: "severity", kind: "pharmacy" };
    return null;
  }
  if (other) return null;

  const matches = named(text, last.places);
  if (matches.length) return { type: "info", ids: matches.slice(0, 3).map((p) => p.id) };
  if (!fresh) return null;

  const km = KM.exec(text);
  if (km && !QUESTION.test(text)) return { type: "radius", radius: Math.min(MAX_RADIUS, Math.max(1, Number(km[1])) * 1000) };
  if (WIDEN.test(text)) {
    const next = WIDER.find((r) => r > last.radius);
    return next ? { type: "radius", radius: next } : null;
  }

  // Hỏi lại về "nó": mọi chữ trong câu đều là chữ hỏi, không nhắc tên nơi nào khác.
  const left = text.split(" ").filter((w) => !ASKING.has(w) && !GENERIC.has(w));
  if (left.length || !(QUESTION.test(text) || (DIRECTIONS.test(text) && POINTING.test(text)))) return null;
  const target = last.focus ?? (last.places.find((p) => p.isOpen === true) ?? last.places[0])?.id;
  return target ? { type: "info", ids: [target] } : null;
}
