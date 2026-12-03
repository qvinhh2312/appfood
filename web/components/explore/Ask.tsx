"use client";

import { MessageCircle, SendHorizontal, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
  onAsk: (text: string) => void;
  onAll: () => void;
  onRetry: () => void;
  onClose: () => void;
};

/** Đã chọn vùng và loại nhưng chưa nói nhu cầu: hỏi trước, chưa bày hàng trăm quán. */
export function NeedStep({ kinds, where, count, failed, enabled, onAsk, onAll, onRetry, onClose }: NeedProps) {
  const [text, setText] = useState("");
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
          <h1 className="font-heading text-2xl leading-tight font-bold">Bạn cần quán thế nào?</h1>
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
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!text.trim()) return;
              onAsk(text.trim());
              setText("");
            }}
          >
            <Input value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} aria-label="Mô tả nhu cầu cho trợ lý" placeholder="Yên tĩnh, đi 3 người, tối nay…" className="h-12 text-base" />
            <Button type="submit" className="size-12 shrink-0" disabled={!enabled || !text.trim()} aria-label="Gửi cho trợ lý">
              <SendHorizontal className="size-5" />
            </Button>
          </form>
          {starters.map((s) => (
            <Button key={s} className="enamel h-12 w-full gap-2 bg-food text-base font-semibold text-white hover:bg-food/90" disabled={!enabled} onClick={() => onAsk(s)}>
              <MessageCircle aria-hidden className="size-5" />
              {starters.length === 1 ? "Hỏi mình vài câu rồi gợi ý" : s.includes("cafe") ? "Gợi ý quán cafe cho mình" : "Gợi ý quán ăn cho mình"}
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

/** Phần "vì sao" đứng trên danh sách gợi ý. */
export function Reasoning({ results, said, onAll }: { results: RankedResult[]; said: string | null; onAll: () => void }) {
  const parts = results[0]?.matches[0]?.breakdown ?? [];
  const notes = [...new Set(results.flatMap((r) => r.notes))];
  const matches = results.flatMap((r) => r.matches);
  const nothingFits = matches.length > 0 && matches.every((m) => !m.matched.length && m.missing.length);
  // Lời giải thích gọn lại để danh sách quán ló ra ngay bên dưới.
  const [open, setOpen] = useState(false);

  return (
    <section aria-label="Vì sao gợi ý" className="space-y-1 text-sm text-pretty">
      <h2 className="font-heading text-lg font-semibold">Vì sao mình gợi ý</h2>
      {nothingFits && (
        <p className="rounded-lg bg-sign px-3 py-2 font-medium text-sign-foreground">Chưa quán nào có dữ liệu khớp điều bạn cần, nên đang xếp theo độ gần và độ đầy đủ dữ liệu.</p>
      )}
      {said && (
        <div className="rounded-lg bg-muted px-3 py-2">
          <p className={`whitespace-pre-line ${open ? "" : "line-clamp-3"}`}>{said}</p>
        </div>
      )}
      {open && (
        <>
          {parts.length > 0 && <p className="text-muted-foreground">Thứ tự theo điểm hợp: {weights(parts)}. Chạm một quán để xem điểm từng phần.</p>}
          {notes.map((note) => (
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
        <button type="button" className="h-11 font-medium text-link underline" onClick={onAll}>
          Xem cả danh sách
        </button>
      </div>
    </section>
  );
}

/** Lối vào trợ lý luôn nằm ở đáy khung danh sách. */
export function AskBar({ followUp, onClick }: { followUp: boolean; onClick: () => void }) {
  return (
    <div className="px-3 py-2">
      <Button className="enamel h-12 w-full gap-2 bg-food text-base font-semibold text-white hover:bg-food/90" onClick={onClick}>
        <MessageCircle aria-hidden className="size-5" />
        {followUp ? "Hỏi thêm trợ lý" : "Hỏi trợ lý"}
      </Button>
    </div>
  );
}
