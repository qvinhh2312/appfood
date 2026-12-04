"use client";

import { icon3d } from "@/lib/icons";
import type { Kind } from "@/lib/explore";
import { KINDS } from "./kinds";
import { ScrollRow } from "./ScrollRow";

/** Chiều cao thanh biểu tượng trên điện thoại (px), chưa tính safe area. */
export const DOCK_HEIGHT = 68;

export type Tab = "explore" | "top" | "gu" | "people" | "list";

type Props = {
  tab: Tab;
  /** Loại đang xem, để tô đúng ô. */
  kinds: Kind[];
  onKind: (kind: Kind) => void;
  onChat: () => void;
  onTop: () => void;
  onGu: () => void;
};

/** Thanh biểu tượng 3D ở đáy: lối vào trợ lý, xếp hạng và từng loại nơi. Cũng là chú thích của ghim. */
export function Dock({ tab, kinds, onKind, onChat, onTop, onGu }: Props) {
  const items = [
    { key: "chat", icon: "chat", label: "Hỏi trợ lý", short: "Hỏi trợ lý", on: false, onClick: onChat },
    { key: "top", icon: "top", label: "Xếp hạng", short: "Xếp hạng", on: tab === "top", onClick: onTop },
    ...(Object.keys(KINDS) as Kind[]).map((k) => ({
      key: k,
      icon: k,
      label: KINDS[k].label,
      short: KINDS[k].short,
      on: tab === "explore" && kinds.includes(k),
      onClick: () => onKind(k),
    })),
    { key: "gu", icon: "heart", label: "Gu của bạn", short: "Gu của bạn", on: tab === "gu", onClick: onGu },
  ];
  return (
    <ScrollRow label="Hỏi trợ lý, xếp hạng và loại nơi muốn tìm" className="!gap-0.5 px-1.5 pt-1.5 pb-1">
      {items.map((item) => (
        <button
          key={item.key}
          type="button"
          aria-label={item.label}
          aria-current={item.on ? "true" : undefined}
          onClick={item.onClick}
          className="group flex min-w-[54px] shrink-0 snap-start flex-col items-center gap-0.5 rounded-2xl px-0.5 py-0.5"
        >
          <span className={`flex size-9 items-center justify-center rounded-full ${item.on ? "bg-pink" : item.key === "chat" ? "bg-card shadow-sm ring-[1.5px] ring-pink" : ""}`}>
            <img src={icon3d(item.icon)} alt="" width={30} height={30} draggable={false} className="icon3d size-[30px] transition-[scale] group-hover:scale-110 group-active:scale-95" />
          </span>
          <span className={`text-[11px] leading-[1.35] whitespace-nowrap ${item.on || item.key === "chat" ? "font-bold" : "font-medium"}`}>{item.short}</span>
        </button>
      ))}
    </ScrollRow>
  );
}
