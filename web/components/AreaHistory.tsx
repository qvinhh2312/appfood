"use client";

import { useRef, useState } from "react";
import { formatDistance } from "@/lib/geo";
import { normalize, type SavedArea } from "@/lib/history";

const SWIPE_DELETE_PX = 90;

type Props = {
  areas: SavedArea[];
  onChange: (areas: SavedArea[]) => void;
  onOpen: (area: SavedArea) => void;
};

export function AreaHistory({ areas, onChange, onOpen }: Props) {
  const remove = (id: string) => onChange(areas.filter((a) => a.id !== id));
  const togglePin = (id: string) =>
    onChange(
      normalize(
        areas.map((a) => (a.id === id ? { ...a, pinned: !a.pinned, at: Date.now() } : a)),
        Date.now(),
      ),
    );

  return (
    <div>
      <div className="flex items-center justify-between px-4 pt-3 pb-1">
        <h2 className="text-sm font-semibold">Lịch sử khu vực</h2>
        {areas.length > 0 && (
          <button
            className="text-xs text-red-700"
            onClick={() => confirm("Xoá toàn bộ lịch sử khu vực?") && onChange([])}
          >
            Xoá tất cả
          </button>
        )}
      </div>
      {areas.length === 0 && (
        <p className="px-4 pb-3 text-sm text-neutral-500">Các vùng bạn đã tìm sẽ hiện ở đây.</p>
      )}
      <ul>
        {areas.map((a) => (
          <Row
            key={a.id}
            area={a}
            onOpen={() => onOpen(a)}
            onPin={() => togglePin(a.id)}
            onRemove={() => remove(a.id)}
          />
        ))}
      </ul>
    </div>
  );
}

type RowProps = { area: SavedArea; onOpen: () => void; onPin: () => void; onRemove: () => void };

function Row({ area, onOpen, onPin, onRemove }: RowProps) {
  const start = useRef<number | null>(null);
  const swiped = useRef(false);
  const [offset, setOffset] = useState(0);

  const reset = () => {
    start.current = null;
    setOffset(0);
  };

  return (
    <li className="relative overflow-hidden border-t border-neutral-100 bg-red-600">
      <span className="absolute inset-y-0 right-4 flex items-center text-sm text-white">Xoá</span>
      <div
        className="relative flex touch-pan-y items-center gap-1 bg-white pr-2"
        style={{ transform: `translateX(${offset}px)` }}
        onPointerDown={(e) => {
          start.current = e.clientX;
          swiped.current = false;
        }}
        onPointerMove={(e) => {
          if (start.current === null) return;
          const dx = Math.min(0, e.clientX - start.current);
          if (dx < -8) swiped.current = true;
          setOffset(swiped.current ? dx : 0);
        }}
        onPointerUp={() => {
          if (offset < -SWIPE_DELETE_PX) onRemove();
          reset();
        }}
        onPointerCancel={reset}
        onPointerLeave={reset}
      >
        <button
          className="min-w-0 flex-1 px-4 py-2.5 text-left"
          onClick={() => !swiped.current && onOpen()}
        >
          <span className="block truncate text-sm">{area.label}</span>
          <span className="block text-xs text-neutral-500">
            {formatDistance(area.radius)} · {new Date(area.at).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" })}
          </span>
        </button>
        <button
          onClick={onPin}
          aria-pressed={area.pinned}
          aria-label={area.pinned ? "Bỏ ghim vùng" : "Ghim vùng lên đầu"}
          title={area.pinned ? "Bỏ ghim" : "Ghim lên đầu"}
          className={`p-2 ${area.pinned ? "" : "opacity-30 grayscale"}`}
        >
          📌
        </button>
        <button onClick={onRemove} aria-label="Xoá vùng" className="p-2 text-neutral-400">
          ✕
        </button>
      </div>
    </li>
  );
}
