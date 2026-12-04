"use client";

import { Check, X } from "lucide-react";

export type Line = { key: string; label: string; onRemove?: () => void };

function Chip({ line }: { line: Line }) {
  const look = "flex h-11 items-center gap-1.5 rounded-[2px] border border-border bg-card px-2.5 text-sm whitespace-nowrap";
  const body = (
    <>
      <Check aria-hidden className="size-4 text-open" />
      {line.label}
    </>
  );
  return line.onRemove ? (
    <button type="button" onClick={line.onRemove} aria-label={`Gỡ ${line.label}`} className={look}>
      {body}
      <X aria-hidden className="size-3.5 text-muted-foreground" />
    </button>
  ) : (
    <span className={look}>{body}</span>
  );
}

/** Phiếu gọn một hàng, cuộn ngang: điện thoại khi sheet chưa mở hết, để còn thấy quán. */
export function TicketStrip({ lines, onClear }: { lines: Line[]; onClear: () => void }) {
  return (
    <div role="group" aria-label="Phiếu của bạn" className="no-scrollbar -mx-4 flex items-center gap-2 overflow-x-auto px-4" data-vaul-no-drag>
      <span aria-hidden className="font-heading shrink-0 text-base font-semibold">
        Phiếu
      </span>
      <ul className="flex gap-2">
        {lines.map((line) => (
          <li key={line.key} className="shrink-0">
            <Chip line={line} />
          </li>
        ))}
      </ul>
      <button type="button" onClick={onClear} className="h-11 shrink-0 px-1 text-sm font-medium whitespace-nowrap text-link underline">
        Xoá phiếu
      </button>
    </div>
  );
}

/** "Phiếu của bạn": mọi điều đang lọc, gỡ được từng dòng. */
export function Ticket({ lines, onClear }: { lines: Line[]; onClear: () => void }) {
  return (
    <div className="drop-shadow-sm">
      <div aria-hidden className="ticket-edge h-1.5 rotate-180 bg-muted" />
      <div className="rounded-b-[2px] bg-muted px-3 pt-0.5 pb-2">
        <div className="flex items-center justify-between">
          <h2 className="font-heading text-lg font-semibold">Phiếu của bạn</h2>
          <button type="button" onClick={onClear} className="-mr-2 h-11 px-2 text-sm font-medium text-link underline">
            Xoá phiếu
          </button>
        </div>
        <ul className="flex flex-wrap gap-2">
          {lines.map((line) => (
            <li key={line.key} className="shrink-0">
              <Chip line={line} />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
