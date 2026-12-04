"use client";

import { LocateFixed, MapPin, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { LatLng } from "@/lib/distance";
import { DISTRICTS, isService, type Area, type Kind } from "@/lib/explore";
import { formatDistance } from "@/lib/geo";
import { KINDS } from "./kinds";

const RADII = [500, 1000, 2000, 3000, 5000];

export type Point = { from: "me" | "pin"; label: string; at: LatLng };

type Props = {
  open: boolean;
  area: Area;
  kinds: Kind[];
  /** Có điểm thì sang bước chọn bán kính. */
  point: Point | null;
  locating: boolean;
  error: string | null;
  onOpenChange: (open: boolean) => void;
  onDistrict: (name: string) => void;
  onLocate: () => void;
  onPickOnMap: () => void;
  onConfirm: (area: Area, kinds: Kind[]) => void;
};

export function AreaDialog(props: Props) {
  const { open, area, point } = props;
  return (
    <Dialog open={open} onOpenChange={props.onOpenChange}>
      <DialogContent
        showCloseButton={false}
        // Bước bán kính nằm sát đáy để còn thấy cái biển vừa cắm trên bản đồ.
        className={`max-h-[88dvh] gap-3 overflow-y-auto rounded-3xl sm:max-w-md ${point ? "top-auto bottom-3 translate-y-0" : ""}`}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <DialogTitle className="font-heading text-2xl font-bold">
              {point ? "Tìm quanh đó bao xa?" : "Bạn muốn tìm ở đâu?"}
            </DialogTitle>
            <DialogDescription>{point ? point.label : "Chọn vị trí của bạn, một quận, hoặc ghim một điểm."}</DialogDescription>
          </div>
          <DialogClose asChild>
            <Button variant="ghost" className="-mt-1 -mr-1 size-11" aria-label="Đóng">
              <X className="size-5" />
            </Button>
          </DialogClose>
        </div>
        {point ? (
          <RadiusStep key={point.label} {...props} point={point} />
        ) : (
          <>
            <Button className="h-12 justify-start gap-2 px-4 text-base" onClick={props.onLocate} disabled={props.locating}>
              <LocateFixed className="size-5" />
              {props.locating ? "Đang định vị…" : "Dùng vị trí của tôi"}
            </Button>
            <Button variant="outline" className="h-12 justify-start gap-2 px-4 text-base" onClick={props.onPickOnMap}>
              <MapPin className="size-5" />
              Ghim một điểm trên bản đồ
            </Button>
            {props.error && (
              <p role="alert" className="text-sm text-destructive">
                {props.error}
              </p>
            )}
            <h3 className="text-sm font-semibold">Hoặc chọn khu vực</h3>
            <div className="grid grid-cols-3 gap-2">
              {Object.keys(DISTRICTS).map((name) => (
                <Button
                  key={name}
                  variant={area.type === "district" && area.name === name ? "default" : "outline"}
                  className="h-12 px-1"
                  onClick={() => props.onDistrict(name)}
                >
                  {name}
                </Button>
              ))}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function RadiusStep({ point, kinds, onConfirm }: Props & { point: Point }) {
  const [picked, setRadius] = useState<number | null>(null);
  const [chosen, setChosen] = useState<Kind[]>(kinds);
  // Xăng, thuốc, tạp hóa: tự đặt 2 km cho tới khi người dùng chọn khác.
  const radius = picked ?? (chosen.length > 0 && chosen.every(isService) ? 2000 : 1000);
  return (
    <>
      <h3 className="text-sm font-semibold">Bán kính</h3>
      <ToggleGroup
        type="single"
        value={String(radius)}
        onValueChange={(v) => v && setRadius(Number(v))}
        variant="outline"
        className="w-full"
        aria-label="Bán kính"
      >
        {RADII.map((r) => (
          <ToggleGroupItem key={r} value={String(r)} className="h-11 flex-1 px-1 data-[state=on]:bg-primary data-[state=on]:text-primary-foreground">
            {formatDistance(r)}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <h3 className="text-sm font-semibold">Bạn muốn đến đâu?</h3>
      <ToggleGroup
        type="multiple"
        value={chosen}
        onValueChange={(v) => setChosen(v as Kind[])}
        variant="outline"
        spacing={2}
        className="w-full flex-wrap"
        aria-label="Loại địa điểm"
      >
        {(Object.keys(KINDS) as Kind[]).map((k) => {
          const Icon = KINDS[k].icon;
          return (
            <ToggleGroupItem key={k} value={k} className="h-11 gap-2 px-3 data-[state=on]:border-primary data-[state=on]:bg-primary data-[state=on]:text-primary-foreground">
              <Icon aria-hidden className="size-4" />
              {KINDS[k].label}
            </ToggleGroupItem>
          );
        })}
      </ToggleGroup>
      <Button className="mt-1 h-12 text-base" onClick={() => onConfirm({ type: "point", ...point, radius }, chosen)}>
        Tìm quanh đây
      </Button>
    </>
  );
}
