"use client";

import { useRef, useState } from "react";

export type Snap = "peek" | "half" | "full";
const ORDER: Snap[] = ["peek", "half", "full"];
const DRAG_PX = 40;

/** Chiều cao sheet (px) theo chiều cao màn hình; full chừa lại thanh tìm kiếm. */
export function sheetHeight(snap: Snap, viewport: number, peek = 188): number {
  if (snap === "peek") return peek;
  if (snap === "half") return Math.round(viewport * 0.5);
  return viewport - 84;
}

type Props = {
  snap: Snap;
  viewport: number;
  /** Chiều cao lúc thu gọn: đủ cho số kết quả và quán đầu tiên. */
  peek: number;
  onSnap: (snap: Snap) => void;
  /** Luôn nằm ở đáy sheet, không cuộn theo danh sách. */
  footer?: React.ReactNode;
  /** Chỗ chừa ở đáy màn hình cho thanh điều hướng (px). */
  bottom?: number;
  /** Đổi khi sang nội dung khác, để cuộn về đầu. */
  resetKey?: string;
  children: React.ReactNode;
};

export function Sheet({ snap, viewport, peek, onSnap, footer, bottom = 0, resetKey, children }: Props) {
  const start = useRef<number | null>(null);
  const [drag, setDrag] = useState(0);
  const move = (step: number) => {
    const next = ORDER[ORDER.indexOf(snap) + step];
    if (next) onSnap(next);
  };
  const end = () => {
    start.current = null;
    setDrag(0);
  };

  return (
    <section
      aria-label="Danh sách địa điểm"
      className={`fixed inset-x-0 z-20 flex flex-col rounded-t-3xl bg-card text-card-foreground shadow-[0_-6px_24px_rgb(8_16_36/0.25)] ${
        drag ? "" : "transition-[height] duration-180 ease-out"
      }`}
      style={{
        height: Math.max(120, sheetHeight(snap, viewport - bottom, peek) - drag),
        bottom: bottom ? `calc(${bottom}px + env(safe-area-inset-bottom))` : 0,
      }}
    >
      <button
        type="button"
        aria-label={`Danh sách đang ${snap === "peek" ? "thu gọn" : snap === "half" ? "mở nửa" : "mở hết"}. Chạm hoặc kéo để đổi`}
        className="flex h-11 shrink-0 cursor-grab touch-none items-center justify-center rounded-t-3xl"
        onPointerDown={(e) => {
          start.current = e.clientY;
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => start.current !== null && setDrag(e.clientY - start.current)}
        onPointerUp={(e) => {
          if (start.current === null) return;
          const dy = e.clientY - start.current;
          end();
          if (Math.abs(dy) > DRAG_PX) move(dy < 0 ? 1 : -1);
          else onSnap(ORDER[(ORDER.indexOf(snap) + 1) % ORDER.length]);
        }}
        onPointerCancel={end}
        onKeyDown={(e) => {
          if (e.key === "ArrowUp") move(1);
          if (e.key === "ArrowDown") move(-1);
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onSnap(ORDER[(ORDER.indexOf(snap) + 1) % ORDER.length]);
          }
        }}
      >
        <span className="h-1.5 w-11 rounded-full bg-muted-foreground/70" />
      </button>
      <div key={resetKey} className={`min-h-0 flex-1 overflow-y-auto overscroll-contain ${footer || bottom ? "" : "pb-[env(safe-area-inset-bottom)]"}`}>
        {children}
      </div>
      {footer && <div className={`shrink-0 border-t border-border ${bottom ? "" : "pb-[env(safe-area-inset-bottom)]"}`}>{footer}</div>}
    </section>
  );
}
