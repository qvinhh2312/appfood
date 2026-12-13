/**
 * Đọc ý cần gấp ngay trên máy, không qua AI: hết xăng, ốm, cần hiệu thuốc, xin chỉ đường tới một
 * quán. Không chắc thì trả null để trợ lý lo.
 */
export type ServiceKind = "fuel" | "pharmacy" | "convenience" | "hospital" | "photobooth";

export type Intent =
  | { type: "service"; kind: ServiceKind | "health"; urgent: boolean }
  | { type: "branches"; name: string };

/** Câu dài hơn thường kèm nhiều ý, để trợ lý đọc. */
const SHORT = 110;

const bare = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d");

/** Khớp cả cụm, không khớp giữa chữ ("ốm" không được ăn vào "gốm"). */
const words = (...phrases: string[]) => new RegExp(`(?<!\\p{L})(?:${phrases.join("|")})(?!\\p{L})`, "u");

type Rule = { marked: RegExp; plain?: RegExp };
const rule = (marked: string[], plain: string[] = []): Rule => ({ marked: words(...marked), plain: plain.length ? words(...plain) : undefined });

// "marked" so với câu có dấu; "plain" chỉ dùng khi người dùng gõ không dấu.
const SEVERE = rule(
  ["khó thở", "đau ngực", "ngất", "bất tỉnh", "co giật", "chảy máu nhiều", "tai nạn", "đột quỵ", "gãy (?:tay|chân|xương)"],
  ["kho tho", "dau nguc", "bat tinh", "co giat", "chay mau nhieu", "tai nan", "dot quy"],
);
const HOSPITAL = rule(["cấp cứu", "bệnh viện"], ["cap cuu", "benh vien"]);
const PHARMACY = rule(["hiệu thuốc", "nhà thuốc", "quầy thuốc"], ["hieu thuoc", "nha thuoc", "quay thuoc"]);
const HEALTH = rule(
  [
    "(?:bị|đang|hơi) (?:ốm|sốt|cảm)",
    "ốm",
    "sốt (?:cao|quá)",
    "đau (?:bụng|đầu|họng|răng|dạ dày)",
    "cảm cúm",
    "buồn nôn",
    "tiêu chảy",
    "dị ứng",
    "mua t ?huốc(?! lá)",
    "cần t ?huốc",
  ],
  ["bi om", "dang om", "bi sot", "dau bung", "dau dau", "dau hong", "cam cum", "tieu chay", "di ung", "mua thuoc(?! la)", "can thuoc"],
);
const FUEL = rule(["hết xăng", "đổ xăng", "cây xăng", "trạm xăng", "mua xăng", "xăng ở đâu"], ["het xang", "do xang", "cay xang", "tram xang", "mua xang"]);
const CONVENIENCE = rule(["tạp hóa", "tạp hoá", "cửa hàng tiện lợi", "tiện lợi", "siêu thị"], ["tap hoa", "tien loi", "sieu thi"]);
const PHOTOBOOTH = rule(["photobooth", "photo booth", "chụp ảnh lấy ngay"], ["chup anh lay ngay"]);
/** Câu đang nói chuyện ăn uống: "đau đầu quá, tìm cafe yên tĩnh" là xin quán, không phải xin thuốc. */
const DINING = rule(["quán", "cafe", "cà phê", "coffee", "ăn", "uống", "lẩu", "phở", "bún", "nhậu"], ["quan", "ca phe", "an gi", "uong", "lau", "pho", "bun", "nhau"]);

const DIRECTIONS =
  /^(?:(?:cho|chỉ|dẫn) (?:mình|tôi|tớ|em)? ?)?(?:chỉ |dẫn |chi |dan )?(?:đường|duong)(?: đi| di)? (?:tới|đến|ra|toi|den) (?:quán |quan )?(.{2,60}?)(?: (?:nhé|nha|với|đi|giúp mình|giúp tôi|được không|nhe|voi))?\s*[?.!]*$/u;

/**
 * Người dùng muốn đánh giá hoặc thêm một quán mà bản đồ chưa có ("tôi muốn đánh giá quán mới",
 * "thêm quán", "quán này chưa có trên map"). Chỉ nhận câu ngắn, rõ ý.
 */
const NEW_PLACE = [
  /(?<!\p{L})(?:đánh giá|review|chấm|thêm|đóng góp|báo|đề xuất|nhập|đăng)(?: một| 1)? (?:quán|nơi|chỗ|địa điểm|cafe|cà phê) (?:mới|chưa có|ngoài)/u,
  /(?<!\p{L})(?:thêm|đóng góp|đề xuất|nhập) (?:một |1 )?(?:quán|nơi|chỗ|địa điểm)(?!\p{L})/u,
  /(?<!\p{L})(?:quán|nơi|chỗ|địa điểm) (?:này )?(?:mới )?chưa (?:có|thấy) (?:trên|ở|trong) (?:bản đồ|map|app|ứng dụng)/u,
  /(?<!\p{L})(?:đánh giá|review|chấm) (?:quán|nơi|chỗ) (?:mà |nào )?(?:bản đồ|map|app) chưa có/u,
];

export function wantsNewPlace(message: string): boolean {
  const text = message.normalize("NFC").toLowerCase().trim().replace(/\s+/g, " ");
  if (!text || text.length > SHORT) return false;
  // Gõ không dấu thì thử lại với bản có dấu tương ứng không thể, nên so từng cụm không dấu.
  if (NEW_PLACE.some((r) => r.test(text))) return true;
  if (bare(text) !== text) return false;
  return /(?<![a-z])(?:danh gia|review|cham|them|dong gop|de xuat|nhap)(?: mot| 1)? (?:quan|noi|cho|dia diem|cafe) (?:moi|chua co)(?![a-z])|(?<![a-z])them (?:mot |1 )?(?:quan|noi|cho|dia diem)(?![a-z])|chua co tren (?:ban do|map|app)/.test(text);
}

export function readIntent(message: string): Intent | null {
  const text = message.normalize("NFC").toLowerCase().trim().replace(/\s+/g, " ");
  if (!text || text.length > SHORT) return null;
  const unmarked = bare(text) === text;
  const has = ({ marked, plain }: Rule) => marked.test(text) || (unmarked && !!plain?.test(text));
  const service = (kind: ServiceKind | "health", urgent = false): Intent => ({ type: "service", kind, urgent });

  if (has(SEVERE)) return service("hospital", true);
  const wanted = DIRECTIONS.exec(text);
  const destination = wanted?.[1].trim();
  // "Chỉ đường tới cây xăng gần nhất" là cần cây xăng, không phải quán tên "cây xăng".
  const looked = destination ?? text;
  const about = ({ marked, plain }: Rule) => marked.test(looked) || (unmarked && !!plain?.test(looked));
  if (about(FUEL)) return service("fuel");
  if (about(HOSPITAL)) return service("hospital", true);
  if (about(PHARMACY)) return service("pharmacy");
  // "Chỉ đường tới đó": không phải tên quán, để trợ lý hiểu theo câu trước.
  if (destination && /^(?:đó|đấy|nó|đây|chỗ (?:đó|đấy|này|kia)|quán (?:đó|đấy|này|kia)|do|no|cho do)$/u.test(destination)) return null;
  if (destination) {
    // Giữ đúng chữ người dùng gõ để tìm tên.
    const original = message.normalize("NFC").replace(/\s+/g, " ").trim();
    const start = text.indexOf(destination);
    return { type: "branches", name: start >= 0 ? original.slice(start, start + destination.length) : destination };
  }
  if (has(DINING)) return null;
  if (has(HEALTH)) return service("health");
  if (has(CONVENIENCE)) return service("convenience");
  if (has(PHOTOBOOTH)) return service("photobooth");
  return null;
}
