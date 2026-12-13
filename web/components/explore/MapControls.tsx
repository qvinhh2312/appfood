"use client";

import { Check, ChevronDown, Clock, LoaderCircle, Navigation } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import type { Tab } from "./Dock";
import { Logo } from "./Logo";

/** onMap: nút nằm trơ trên bản đồ thì to hơn và đảo màu (mực trên nền sáng, trắng trên nền tối). */
export function RoundButton({ label, onClick, pressed, onMap, children }: { label: string; onClick: () => void; pressed?: boolean; onMap?: boolean; children: React.ReactNode }) {
  const size = onMap ? "size-11 md:size-12 ring-2 ring-card shadow-[0_4px_14px_rgb(10_12_24/0.4)] [&_svg]:size-[22px] md:[&_svg]:size-6" : "size-10 puff";
  const colour = pressed ? "bg-pink text-pink-foreground" : onMap ? "bg-primary text-primary-foreground" : "bg-card text-card-foreground";
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      onClick={onClick}
      className={`tap pointer-events-auto flex shrink-0 items-center justify-center rounded-full transition-[scale] active:scale-95 ${size} ${colour}`}
    >
      {children}
    </button>
  );
}

const PILL = "tap puff pointer-events-auto flex h-10 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13px] leading-[1.35] font-semibold whitespace-nowrap transition-[scale] active:scale-95";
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
  /** Điện thoại: nút đặt ở góc phải của hàng thay cho nút "Quanh tôi". */
  corner?: React.ReactNode;
  className?: string;
};

/** Hàng lọc nổi ngay trên thanh biểu tượng: xem của ai, đang mở, quanh tôi. */
export function FilterPills({ tab, openOnly, nearMe, locating, onEveryone, onFollowing, onMine, onOpenOnly, onLocate, corner, className = "" }: Props) {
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
            {whose} <ChevronDown aria-hidden className="size-3.5" />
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
        <Clock aria-hidden className="size-4" strokeWidth={2.5} /> Đang mở
      </button>
      {corner ? (
        <span className="ml-auto flex">{corner}</span>
      ) : (
      <button
        type="button"
        aria-label={locating ? "Đang định vị" : "Quanh tôi"}
        title="Quanh tôi"
        aria-pressed={nearMe}
        onClick={onLocate}
        disabled={locating}
        className={`tap pointer-events-auto ml-auto flex size-11 shrink-0 md:size-12 items-center justify-center rounded-full shadow-[0_4px_14px_rgb(10_12_24/0.4)] ring-2 ring-card transition-[scale] active:scale-95 ${nearMe ? "bg-pink text-pink-foreground" : "bg-primary text-primary-foreground"}`}
      >
        {locating ? <LoaderCircle aria-hidden className="size-6 animate-spin" /> : <Navigation aria-hidden className="size-[22px] fill-current" />}
      </button>
      )}
    </div>
  );
}

/** Màn đầu: một câu mời hỏi, ngay trên hàng lọc. */
export function AskPill({ hint, onClick }: { hint: string; onClick: () => void }) {
  return (
    <button type="button" aria-label="Hỏi trợ lý" onClick={onClick} className="pointer-events-auto flex min-h-11 w-full items-center gap-2.5 rounded-full bg-card py-1 pr-4 pl-1.5 text-left text-card-foreground puff">
      <Logo className="size-9 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="font-heading block text-sm leading-[1.35] font-bold">Bạn cần gì?</span>
        <span className="block truncate text-xs text-muted-foreground">{hint}</span>
      </span>
    </button>
  );
}
