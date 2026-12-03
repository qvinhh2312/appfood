"use client";

import { Compass, Heart, MessageCircle } from "lucide-react";

/** Chiều cao thanh đáy (px), chưa tính safe area. */
export const TAB_HEIGHT = 60;

type Props = { tab: "explore" | "gu"; onExplore: () => void; onGu: () => void; onChat: () => void };

/** Điện thoại: ba lối đi chính nằm trong tầm ngón cái. */
export function TabBar({ tab, onExplore, onGu, onChat }: Props) {
  const items = [
    { key: "explore", label: "Khám phá", icon: Compass, onClick: onExplore },
    { key: "chat", label: "Hỏi trợ lý", icon: MessageCircle, onClick: onChat },
    { key: "gu", label: "Gu của bạn", icon: Heart, onClick: onGu },
  ];
  return (
    <nav aria-label="Điều hướng chính" className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card pb-[env(safe-area-inset-bottom)]">
      <ul className="grid grid-cols-3 gap-1 px-2" style={{ height: TAB_HEIGHT }}>
        {items.map(({ key, label, icon: Icon, onClick }) => (
          <li key={key} className="flex items-center">
            <button
              type="button"
              aria-current={key === tab ? "page" : undefined}
              onClick={onClick}
              className={`flex h-12 w-full flex-col items-center justify-center gap-0.5 rounded-lg text-sm leading-tight font-medium ${
                key === "chat" ? "enamel bg-food text-white" : key === tab ? "bg-muted text-foreground" : "text-muted-foreground"
              }`}
            >
              <Icon aria-hidden className="size-5" />
              {label}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
