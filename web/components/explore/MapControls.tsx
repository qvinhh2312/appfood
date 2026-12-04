"use client";

import { Check, ChevronDown, LocateFixed } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import type { Tab } from "./Dock";
import { Logo } from "./Logo";

export function RoundButton({ label, onClick, pressed, children }: { label: string; onClick: () => void; pressed?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      onClick={onClick}
      className={`pointer-events-auto flex size-12 shrink-0 items-center justify-center rounded-full shadow-[0_3px_12px_rgb(20_20_30/0.2)] ${pressed ? "bg-pink text-pink-foreground" : "bg-card text-card-foreground"}`}
    >
      {children}
    </button>
  );
}

const PILL = "pointer-events-auto flex h-11 shrink-0 items-center gap-1 rounded-full px-3 text-base font-semibold whitespace-nowrap shadow-[0_3px_12px_rgb(20_20_30/0.18)]";
const ITEM = "flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-xl px-3 text-base outline-none select-none data-highlighted:bg-muted";

type Props = {
  tab: Tab;
  openOnly: boolean;
  nearMe: boolean;
  locating: boolean;
  onEveryone: () => void;
  onFollowing: () => void;
  onMine: () => void;
  onOpenOnly: () => void;
  onLocate: () => void;
  className?: string;
};

/** Hàng lọc nổi ngay trên thanh biểu tượng: xem của ai, đang mở, quanh tôi. */
export function FilterPills({ tab, openOnly, nearMe, locating, onEveryone, onFollowing, onMine, onOpenOnly, onLocate, className = "" }: Props) {
  const whose = tab === "people" ? "Theo dõi" : tab === "gu" ? "Của bạn" : tab === "list" ? "Danh sách" : "Mọi người";
  const choices = [
    { label: "Mọi người", on: tab === "explore" || tab === "top", pick: onEveryone },
    { label: "Người bạn theo dõi", on: tab === "people", pick: onFollowing },
    { label: "Quán của bạn", on: tab === "gu", pick: onMine },
  ];
  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <DropdownMenu.Root modal={false}>
        <DropdownMenu.Trigger asChild>
          <button type="button" aria-label={`Đang xem: ${whose}. Đổi`} className={`${PILL} bg-card text-card-foreground`}>
            {whose} <ChevronDown aria-hidden className="size-4" />
          </button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content side="top" align="start" sideOffset={8} collisionPadding={12} className="z-60 w-64 rounded-2xl border border-border bg-popover p-2 text-popover-foreground shadow-2xl">
            {choices.map((c) => (
              <DropdownMenu.Item key={c.label} className={ITEM} onSelect={c.pick}>
                {c.label} {c.on && <Check aria-hidden className="size-5" />}
              </DropdownMenu.Item>
            ))}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      <button type="button" aria-pressed={openOnly} onClick={onOpenOnly} className={`${PILL} ${openOnly ? "bg-primary text-primary-foreground" : "bg-card text-card-foreground"}`}>
        Đang mở
      </button>
      <button type="button" onClick={onLocate} disabled={locating} className={`${PILL} ml-auto ${nearMe ? "bg-primary text-primary-foreground" : "bg-card text-card-foreground"}`}>
        <LocateFixed aria-hidden className="size-5" /> {locating ? "Định vị…" : "Quanh tôi"}
      </button>
    </div>
  );
}

/** Màn đầu: một câu mời hỏi, ngay trên hàng lọc. */
export function AskPill({ hint, onClick }: { hint: string; onClick: () => void }) {
  return (
    <button type="button" aria-label="Hỏi trợ lý" onClick={onClick} className="pointer-events-auto flex min-h-16 w-full items-center gap-3 rounded-3xl bg-card py-2 pr-4 pl-3 text-left text-card-foreground shadow-[0_6px_24px_rgb(20_20_30/0.2)]">
      <Logo className="size-11 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="font-heading block text-xl leading-[1.35] font-bold">Bạn cần gì?</span>
        <span className="block truncate text-sm text-muted-foreground">{hint}</span>
      </span>
    </button>
  );
}
