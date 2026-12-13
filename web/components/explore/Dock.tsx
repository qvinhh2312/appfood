"use client";

import { icon3d } from "@/lib/icons";
import type { Kind } from "@/lib/explore";
import { KINDS } from "./kinds";
import { ScrollRow } from "./ScrollRow";

/** Chiều cao thanh biểu tượng trên điện thoại (px), chưa tính safe area. */
export const DOCK_HEIGHT = 104;

export type Tab = "explore" | "top" | "gu" | "people" | "list";

type Props = {
  tab: Tab;
  /** Loại đang xem, để tô đúng ô. */
  kinds: Kind[];
  onKind: (kind: Kind) => void;
  /** Khung chat đang mở thì bỏ nút trợ lý, nhường chỗ cho các loại. */
  chatting?: boolean;
  onChat: () => void;
  onGu: () => void;
};

/** Điện thoại: không hộp, biểu tượng nằm thẳng trên bản đồ. Máy tính giữ hộp nổi. */
const BOX = "md:rounded-[22px] md:border md:border-border md:bg-card/95 md:text-card-foreground md:shadow-[0_3px_14px_rgb(20_20_30/0.16)]";

/** Rê chuột hay đi bằng bàn phím tới đâu thì biểu tượng ở đó nổi lên; lướt qua lại thì ô trước
    hạ xuống đúng lúc ô sau nhô lên. Máy đòi bớt chuyển động thì đứng yên. */
const FLOAT =
  "icon3d size-9 md:size-10 transition-[translate,scale,filter] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:-translate-y-2 group-hover:scale-[1.2] group-hover:drop-shadow-[0_8px_6px_rgb(20_20_30/0.28)] group-focus-visible:-translate-y-2 group-focus-visible:scale-[1.2] group-active:scale-95 motion-reduce:transition-none motion-reduce:group-hover:translate-y-0 motion-reduce:group-hover:scale-100 motion-reduce:group-focus-visible:translate-y-0 motion-reduce:group-focus-visible:scale-100";

type Item = { key: string; icon: string; label: string; short: string; on: boolean; onClick: () => void; ring?: boolean };

function DockButton({ item, className }: { item: Item; className: string }) {
  return (
    <button
      type="button"
      aria-label={item.label}
      aria-current={item.on ? "true" : undefined}
      onClick={item.onClick}
      className={`group flex flex-col items-center justify-end gap-0.5 rounded-2xl px-0.5 py-0.5 ${className}`}
    >
      <span className={`flex size-11 md:size-12 items-center justify-center rounded-full transition-colors duration-200 ${item.on ? "bg-pink" : item.ring ? "ring-2 ring-pink" : "group-hover:bg-muted"}`}>
        <img src={icon3d(item.icon)} alt="" width={36} height={36} draggable={false} className={FLOAT} />
      </span>
      <span className={`dock-label text-[12px] leading-[1.35] whitespace-nowrap ${item.on || item.ring ? "font-bold" : "font-medium group-hover:font-bold"}`}>{item.short}</span>
    </button>
  );
}

/** Đáy màn hình: "Gu" bên trái, hộp các loại nơi ở giữa (cũng là chú thích của ghim), trợ lý bên
    phải. */
/** Thứ tự các loại trên vòm cung: nơi hay đi nhất ở lõi (cafe giữa, quán ăn, photobooth, tiện lợi
    sát bên), xăng và thuốc ra hai đầu. */
const ORDER: Kind[] = ["fuel", "pharmacy", "photobooth", "cafe", "restaurant", "convenience"];

export function Dock({ tab, kinds, chatting, onKind, onChat, onGu }: Props) {
  // Bệnh viện không có ô ở đáy: chỉ tìm qua "Cần gấp" và trợ lý.
  const places: Item[] = ORDER.map((k) => ({
    key: k,
    icon: k,
    label: KINDS[k].label,
    short: KINDS[k].short,
    on: tab === "explore" && kinds.includes(k),
    onClick: () => onKind(k),
  }));
  // Loại đang chọn ra giữa; chưa chọn thì cafe ở giữa.
  const centred = Math.max(0, places.findIndex((p) => p.on) >= 0 ? places.findIndex((p) => p.on) : places.findIndex((p) => p.key === "cafe"));
  const side = `${BOX} pointer-events-auto flex h-[68px] w-[56px] shrink-0 items-center justify-center md:h-[76px] md:w-[62px]`;
  return (
    <div className="flex items-end justify-center gap-1.5 px-1.5">
      <div className={side}>
        <DockButton item={{ key: "gu", icon: "heart", label: "Gu", short: "Gu", on: tab === "gu", onClick: onGu }} className="w-full" />
      </div>
      <div className={`${BOX} pointer-events-auto min-w-0 flex-1 md:w-[440px] md:flex-none`}>
        <ScrollRow label="Loại nơi muốn tìm" arch={30} center={centred} className="!gap-0.5 snap-mandatory px-[calc(50%-28px)] pt-11 pb-1 md:px-[calc(50%-38px)]">
          {places.map((item) => (
            <DockButton key={item.key} item={item} className="min-w-[56px] shrink-0 snap-center transition-[translate,scale,opacity] duration-500 ease-out motion-reduce:transition-none md:min-w-[76px]" />
          ))}
        </ScrollRow>
      </div>
      {!chatting && (
        <div className={side}>
          <DockButton item={{ key: "chat", icon: "chat", label: "Hỏi trợ lý", short: "Trợ lý", on: false, ring: true, onClick: onChat }} className="w-full" />
        </div>
      )}
    </div>
  );
}
