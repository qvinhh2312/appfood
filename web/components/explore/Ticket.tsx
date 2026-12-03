"use client";

import { Check, X } from "lucide-react";

export type Line = { key: string; label: string; onRemove?: () => void };

/** Một dòng tóm phiếu cho lúc sheet thu gọn; chạm để mở cả phiếu. */
export function TicketSummary({ lines, onOpen }: { lines: Line[]; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className="flex h-11 w-full items-center gap-2 rounded-[2px] border border-border bg-muted px-3 text-left text-sm">
      <span className="font-heading shrink-0 text-lg font-semibold">Phiếu của bạn</span>
      <span className="min-w-0 flex-1 truncate">{lines.map((l) => l.label).join(", ")}</span>
      <span className="shrink-0 font-medium text-link underline">Xem {lines.length}</span>
    </button>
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
              {line.onRemove ? (
                <button
                  type="button"
                  onClick={line.onRemove}
                  aria-label={`Gỡ ${line.label}`}
                  className="flex h-11 items-center gap-1.5 rounded-[2px] border border-border bg-card px-2.5 text-sm"
                >
                  <Check aria-hidden className="size-4 text-open" />
                  {line.label}
                  <X aria-hidden className="size-3.5 text-muted-foreground" />
                </button>
              ) : (
                <span className="flex h-11 items-center gap-1.5 rounded-[2px] border border-border bg-card px-2.5 text-sm">
                  <Check aria-hidden className="size-4 text-open" />
                  {line.label}
                </span>
              )}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
