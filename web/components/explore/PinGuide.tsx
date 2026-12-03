"use client";

import { LocateFixed, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { formatDistance } from "@/lib/geo";

const RADII = [300, 500, 1000, 2000];

type Props = {
  /** Tên chỗ trợ lý nhận ra, ví dụ "Hồ Gươm". */
  label: string;
  pinned: boolean;
  radius: number;
  locating: boolean;
  error: string | null;
  onCentre: () => void;
  onMe: () => void;
  onRadius: (radius: number) => void;
  onRepin: () => void;
  onConfirm: () => void;
  onCancel: () => void;
};

/** Hai bước trước khi gợi ý quanh một địa danh: ghim đúng chỗ, rồi chọn bán kính. */
export function PinGuide({ label, pinned, radius, locating, error, onCentre, onMe, onRadius, onRepin, onConfirm, onCancel }: Props) {
  const radii = RADII.includes(radius) ? RADII : [...RADII, radius].sort((a, b) => a - b);
  return (
    <div className="space-y-3 p-4">
      <div>
        <p className="text-sm text-muted-foreground">Bước {pinned ? 2 : 1}/3</p>
        <h1 className="font-heading text-2xl leading-tight font-bold">{pinned ? "Tìm quanh ghim bao xa?" : `Ghim chỗ bạn muốn đến ở ${label}`}</h1>
        <p className="text-sm text-pretty text-muted-foreground">
          {pinned ? "Vòng nét đứt trên bản đồ là vùng sẽ tìm." : "Kéo bản đồ để xem quanh đó rồi chạm vào đúng chỗ."}
        </p>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {pinned ? (
        <>
          <ToggleGroup type="single" value={String(radius)} onValueChange={(v) => v && onRadius(Number(v))} variant="outline" className="w-full" aria-label="Bán kính">
            {radii.map((r) => (
              <ToggleGroupItem key={r} value={String(r)} className="h-12 flex-1 px-1 text-base data-[state=on]:bg-primary data-[state=on]:text-primary-foreground">
                {formatDistance(r)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <Button className="enamel h-12 w-full text-base font-semibold" onClick={onConfirm}>
            Chọn bán kính này
          </Button>
        </>
      ) : (
        <>
          <Button className="enamel h-12 w-full gap-2 text-base font-semibold" onClick={onCentre}>
            <MapPin aria-hidden className="size-5" /> Ghim giữa {label}
          </Button>
          <Button variant="outline" className="h-12 w-full gap-2 text-base" onClick={onMe} disabled={locating}>
            <LocateFixed aria-hidden className="size-5" /> {locating ? "Đang định vị…" : "Tôi đang đứng ở đó"}
          </Button>
        </>
      )}
      <div className="flex justify-between">
        {pinned ? (
          <Button variant="ghost" className="h-11 px-0 underline" onClick={onRepin}>
            Ghim lại
          </Button>
        ) : (
          <span />
        )}
        <Button variant="ghost" className="h-11 px-0 underline" onClick={onCancel}>
          Thôi, về màn tìm kiếm
        </Button>
      </div>
    </div>
  );
}
