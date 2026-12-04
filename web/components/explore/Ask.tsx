"use client";

import { MessageCircle, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { RankedResult } from "@/lib/chatApi";
import type { Kind } from "@/lib/explore";
import { weights } from "@/lib/reasons";
import { KINDS } from "./kinds";

type NeedProps = {
  kinds: Kind[];
  where: string;
  count: number | null;
  failed: boolean;
  /** null khi còn đang hỏi máy chủ. */
  enabled: boolean | null;
  /** Câu người dùng đã nói trước khi ghim; có thì cho sửa và nói thêm. */
  said: string | null;
  onAsk: (text: string) => void;
  /** Bỏ qua trợ lý, tự tìm theo điều vừa gõ. */
  onSelf: (text: string) => void;
  onAll: () => void;
  onRetry: () => void;
  onClose: () => void;
};

/** Đã chọn vùng và loại nhưng chưa nói nhu cầu: hỏi trước, chưa bày hàng trăm quán. */
export function NeedStep({ kinds, where, count, failed, enabled, said, onAsk, onSelf, onAll, onRetry, onClose }: NeedProps) {
  const [text, setText] = useState(said ?? "");
  const add = (extra: string) => setText((t) => (t.includes(extra) ? t : t.trim() ? `${t.trim()}, ${extra}` : extra));
  const only = kinds.length === 1 ? kinds[0] : null;
  const what = only ? KINDS[only].label.toLowerCase() : "địa điểm";
  const starters =
    only === "cafe"
      ? ["Mình muốn đi cafe quanh đây"]
      : only === "restaurant"
        ? ["Mình muốn đi ăn quanh đây"]
        : ["Mình muốn đi ăn quanh đây", "Mình muốn đi cafe quanh đây"];

  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          {said && <p className="text-sm text-muted-foreground">Bước 3/3</p>}
          <h1 className="font-heading text-2xl leading-tight font-bold">{said ? "Quanh đây bạn muốn tìm gì?" : "Bạn cần quán thế nào?"}</h1>
          <p className="text-sm text-pretty text-muted-foreground" aria-live="polite">
            {failed ? "Chưa đếm được quán. " : count === null ? "Đang đếm quán… " : `Có ${count} ${what} ${where}. `}
            Nói nhu cầu, mình chọn vài quán và giải thích vì sao.
          </p>
        </div>
        <Button variant="ghost" className="-mr-2 size-11 shrink-0" onClick={onClose} aria-label="Về màn tìm kiếm">
          <X className="size-5" />
        </Button>
      </div>
      {enabled === false ? (
        <p role="alert" className="text-sm">
          Trợ lý chưa bật, bạn vẫn xem được danh sách bên dưới.
        </p>
      ) : (
        <>
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!text.trim()) return;
              onAsk(text.trim());
              setText("");
            }}
          >
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={900}
              rows={2}
              aria-label="Mô tả nhu cầu cho trợ lý"
              placeholder="Yên tĩnh, đi 3 người, tối nay…"
              className="w-full rounded-lg border border-input bg-card px-3 py-2 text-base"
            />
            <div role="group" aria-label="Thêm nhanh" className="flex flex-wrap gap-2">
              {(only === "restaurant" ? ["đi 2 người", "ngồi ngoài trời", "dưới 100k", "tối nay"] : ["đi 2 người", "yên tĩnh", "view đẹp", "tối nay"]).map((extra) => (
                <Button key={extra} type="button" variant="outline" className="h-11 px-3" onClick={() => add(extra)}>
                  + {extra}
                </Button>
              ))}
            </div>
            <Button type="submit" className="enamel h-12 w-full gap-2 bg-food text-base font-semibold text-white hover:bg-food/90" disabled={!enabled || !text.trim()}>
              <MessageCircle aria-hidden className="size-5" /> Hỏi mình thêm rồi gợi ý
            </Button>
            {text.trim() && (
              <Button type="button" variant="outline" className="h-12 w-full text-base" onClick={() => onSelf(text.trim())}>
                Bỏ qua gợi ý, tự tìm theo ý này
              </Button>
            )}
          </form>
          {!text.trim() &&
            starters.map((s) => (
              <Button key={s} variant="outline" className="h-12 w-full text-base" disabled={!enabled} onClick={() => onAsk(s)}>
                {starters.length === 1 ? "Chưa biết nói sao, hỏi mình đi" : s.includes("cafe") ? "Gợi ý quán cafe cho mình" : "Gợi ý quán ăn cho mình"}
              </Button>
            ))}
        </>
      )}
      {failed ? (
        <Button variant="outline" className="h-11 w-full" onClick={onRetry}>
          Thử lại
        </Button>
      ) : (
        <button type="button" className="h-11 w-full text-sm font-medium text-link underline" onClick={onAll}>
          Tự xem cả danh sách{count === null ? "" : ` (${count})`}
        </button>
      )}
    </div>
  );
}

/** Cách xếp hạng, nói bằng lời thường. Công thức đầy đủ ở design.md mục 25. */
function HowRanked() {
  return (
    <ul className="list-disc space-y-0.5 pl-5 text-muted-foreground">
      <li>Chỉ quán có bằng chứng khớp ít nhất một điều bạn cần mới được gợi ý.</li>
      <li>Bằng chứng: đánh giá đã duyệt, bài đăng và bài web đã duyệt; đoán từ tên quán thì ghi là đoán.</li>
      <li>Điểm đánh giá chấm riêng từng tiêu chí; điều bạn chọn tính nặng gấp 4 điều khác.</li>
      <li>Đánh giá mới và của người cùng gu nặng hơn; tài khoản mới, gửi dồn dập, chép chữ thì nhẹ đi.</li>
      <li>Quán ít đánh giá bị kéo về mức trung bình chung, nên vài lượt 5 sao chưa đủ đứng đầu.</li>
    </ul>
  );
}

/** Không có điều gì để so khớp (thường là sau khi bỏ hết tiêu chí): danh sách này không phải gợi ý theo gu. */
export const isPlain = (results: RankedResult[]) =>
  results.every(({ criteria }) => !criteria.required.length && !criteria.preferred.length && !criteria.name_query);

/** Phần "vì sao" đứng trên danh sách gợi ý. */
export function Reasoning({ results, said, onAll }: { results: RankedResult[]; said: string | null; onAll: () => void }) {
  const parts = results[0]?.matches[0]?.breakdown ?? [];
  const notes = [...new Set(results.flatMap((r) => r.notes))];
  const nothing = results.every((r) => !r.matches.length);
  const plain = !nothing && isPlain(results);
  // Lời giải thích gọn lại để danh sách quán ló ra ngay bên dưới.
  const [open, setOpen] = useState(false);

  return (
    <section aria-label="Vì sao gợi ý" className="space-y-1 text-sm text-pretty">
      <h2 className="font-heading text-lg font-semibold">{nothing ? "Mình chưa dám gợi ý quán nào" : plain ? "Chưa lọc theo gu nào" : "Vì sao mình gợi ý"}</h2>
      {nothing && (
        <div className="space-y-1 rounded-lg bg-sign px-3 py-2 font-medium text-sign-foreground">
          {(notes.length ? notes : ["Chưa quán nào trong vùng khớp điều bạn cần."]).map((note) => (
            <p key={note}>{note}</p>
          ))}
        </div>
      )}
      {plain && (
        <p className="rounded-lg bg-sign px-3 py-2 font-medium text-sign-foreground">Mới xếp theo độ gần và thông tin đầy đủ, chưa phải quán hợp ý bạn.</p>
      )}
      {/* Không có lời của trợ lý (lọc bằng phiếu, mở lại lần cũ) thì vẫn phải nói xếp theo gì. */}
      {!said && !nothing && !plain && parts.length > 0 && !open && <p>Xếp theo: {weights(parts)}.</p>}
      {said && !nothing && !plain && (
        <div className="rounded-lg bg-muted px-3 py-2">
          <p className={`whitespace-pre-line ${open ? "" : "line-clamp-3"}`}>{said}</p>
        </div>
      )}
      {open && (
        <>
          <HowRanked />
          {parts.length > 0 && <p className="text-muted-foreground">Lần này điểm hợp gồm: {weights(parts)}. Chạm một quán để xem điểm từng phần.</p>}
          {!nothing &&
            notes
              .filter((note) => !(plain && note.startsWith("Chưa lọc theo")))
              .map((note) => (
              <p key={note} className="text-muted-foreground">
                {note}
              </p>
            ))}
        </>
      )}
      <div className="flex flex-wrap justify-between gap-x-3">
        <button type="button" aria-expanded={open} className="h-11 font-medium text-link underline" onClick={() => setOpen(!open)}>
          {open ? "Thu gọn" : "Đọc hết và cách xếp"}
        </button>
        {!nothing && (
          <button type="button" className="h-11 font-medium text-link underline" onClick={onAll}>
            Xem cả danh sách
          </button>
        )}
      </div>
      {nothing && (
        <>
          <Button className="h-12 w-full text-base" onClick={onAll}>
            Tự xem cả danh sách
          </Button>
          <p className="text-muted-foreground">Danh sách chung xếp theo sao, nguồn nhắc tới và độ gần, không phải theo điều bạn vừa kể.</p>
        </>
      )}
    </section>
  );
}
