"use client";

import { Heart, LocateFixed, MapPinned, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Kind } from "@/lib/explore";
import { KINDS } from "./kinds";

type Props = {
  /** Biển ghi nơi sẽ tìm khi chạm một loại. */
  where: string;
  locating: boolean;
  onKind: (kind: Kind) => void;
  onNearMe: () => void;
  onArea: () => void;
  onChat: () => void;
  onGu: () => void;
};

/** Màn đầu: chưa ai hỏi gì thì chưa bày danh sách, chỉ đưa lối vào. */
export function HomePanel({ where, locating, onKind, onNearMe, onArea, onChat, onGu }: Props) {
  return (
    <div className="space-y-3 p-4">
      <div>
        <h1 className="font-heading text-2xl leading-tight font-bold">Bạn đang tìm gì?</h1>
        <p className="text-sm text-muted-foreground">Chạm một loại để tìm {where}.</p>
      </div>
      <div role="group" aria-label="Loại nơi muốn tìm" className="grid grid-cols-5 gap-1.5">
        {(Object.keys(KINDS) as Kind[]).map((k) => {
          const { label, short, plate, icon: Icon } = KINDS[k];
          return (
            <button key={k} type="button" aria-label={label} onClick={() => onKind(k)} className="group flex min-w-0 flex-col items-center gap-1.5 rounded-[6px] py-1">
              <span className={`enamel flex h-14 w-full items-center justify-center transition-transform group-active:translate-y-0.5 ${plate}`}>
                <Icon aria-hidden className="size-6" />
              </span>
              <span className="text-sm leading-tight font-medium">{short}</span>
            </button>
          );
        })}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" className="h-12 gap-2 text-base" onClick={onNearMe} disabled={locating}>
          <LocateFixed aria-hidden className="size-5" /> {locating ? "Đang định vị…" : "Quanh tôi"}
        </Button>
        <Button variant="outline" className="h-12 gap-2 text-base" onClick={onArea}>
          <MapPinned aria-hidden className="size-5" /> Chọn khu vực
        </Button>
      </div>
      {/* Điện thoại đã có hai lối này ở thanh đáy. */}
      <div className="flex gap-2 max-md:hidden">
        <Button className="enamel h-12 flex-1 gap-2 bg-food text-base font-semibold text-white hover:bg-food/90" onClick={onChat}>
          <MessageCircle aria-hidden className="size-5" /> Hỏi trợ lý
        </Button>
        <Button variant="outline" className="h-12 gap-2 text-base" onClick={onGu}>
          <Heart aria-hidden className="size-5" /> Gu của bạn
        </Button>
      </div>
    </div>
  );
}
