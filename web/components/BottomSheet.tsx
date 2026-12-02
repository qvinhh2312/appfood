"use client";

import { useRef, useState } from "react";

export type Snap = "collapsed" | "half" | "full";

const ORDER: Snap[] = ["collapsed", "half", "full"];
const HEIGHT: Record<Snap, string> = {
  collapsed: "h-28",
  half: "h-[50dvh]",
  full: "h-full",
};
const DRAG_PX = 40;

type Props = {
  snap: Snap;
  onSnap: (snap: Snap) => void;
  header: React.ReactNode;
  children: React.ReactNode;
};

/** Điện thoại: ngăn kéo 3 nấc. Máy tính: cột bên trái, luôn mở hết. */
export function BottomSheet({ snap, onSnap, header, children }: Props) {
  const start = useRef<number | null>(null);
  const [dragged, setDragged] = useState(0);

  const move = (step: number) => {
    const next = ORDER[ORDER.indexOf(snap) + step];
    if (next) onSnap(next);
  };

  return (
    <section
      className={`pointer-events-auto flex min-h-0 flex-col rounded-t-2xl bg-white shadow-[0_-4px_20px_rgb(0_0_0/0.15)] transition-[height] md:h-auto md:flex-1 md:rounded-none md:shadow-none ${HEIGHT[snap]}`}
      style={dragged ? { translate: `0 ${Math.max(dragged, -DRAG_PX)}px` } : undefined}
    >
      <button
        aria-label="Kéo hoặc chạm để mở rộng, thu gọn"
        className="flex h-6 shrink-0 cursor-grab touch-none items-center justify-center md:hidden"
        onPointerDown={(e) => {
          start.current = e.clientY;
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => start.current !== null && setDragged(e.clientY - start.current)}
        onPointerUp={(e) => {
          if (start.current === null) return;
          const dy = e.clientY - start.current;
          start.current = null;
          setDragged(0);
          if (Math.abs(dy) > DRAG_PX) move(dy < 0 ? 1 : -1);
          else onSnap(ORDER[(ORDER.indexOf(snap) + 1) % ORDER.length]);
        }}
        onPointerCancel={() => {
          start.current = null;
          setDragged(0);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowUp") move(1);
          if (e.key === "ArrowDown") move(-1);
        }}
      >
        <span className="h-1.5 w-10 rounded-full bg-neutral-300" />
      </button>
      <div className="shrink-0 border-b border-neutral-100 px-4 pb-2 md:pt-3">{header}</div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
    </section>
  );
}
