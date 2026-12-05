"use client";

import { LocateFixed } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { formatDistance } from "@/lib/geo";
import { WIDER } from "@/lib/services";

type Props = {
  /** Ví dụ "trạm xăng, hiệu thuốc". */
  what: string;
  radius: number;
  open: number;
  unknown: number;
  /** null khi vùng tìm đã là quanh chỗ bạn đứng. */
  onMe: (() => void) | null;
  locating: boolean;
  onRadius: (radius: number) => void;
};

/** Nói thẳng trong phạm vi đang tìm có gì đang mở; rộng thêm hay không là người dùng chọn. */
export function ServiceBanner({ what, radius, open, unknown, onMe, locating, onRadius }: Props) {
  const [widening, setWidening] = useState(false);
  const wider = WIDER.filter((r) => r > radius);
  return (
    <div className="space-y-2 rounded-2xl border border-border bg-muted p-3 text-sm">
      <p role="status" className="font-semibold text-pretty">
        {open
          ? `${open} nơi đang mở cửa trong phạm vi ${formatDistance(radius)}.`
          : `Không có ${what} nào chắc chắn đang mở cửa trong phạm vi ${formatDistance(radius)}.`}
      </p>
      {unknown > 0 && <p className="text-pretty">{unknown} nơi chưa rõ giờ mở cửa và chưa chắc còn ở đó, đi xa thì tính sẵn nơi dự phòng.</p>}
      {onMe && (
        <Button variant="outline" className="h-11 w-full gap-2" onClick={onMe} disabled={locating}>
          <LocateFixed aria-hidden className="size-4" /> {locating ? "Đang định vị…" : "Tìm quanh chỗ tôi đứng"}
        </Button>
      )}
      {!open && !widening && wider.length > 0 && (
        <Button className="h-11 w-full" onClick={() => setWidening(true)}>
          Muốn mở rộng phạm vi tìm?
        </Button>
      )}
      {(widening || (open > 0 && radius > 2000)) && wider.length > 0 && (
        <fieldset>
          <legend className="mb-1.5 font-semibold">Chọn bán kính muốn tìm</legend>
          <div className="flex flex-wrap gap-2">
            {wider.map((r) => (
              <Button
                key={r}
                variant="outline"
                className="h-11 min-w-16"
                onClick={() => {
                  setWidening(false);
                  onRadius(r);
                }}
              >
                {formatDistance(r)}
              </Button>
            ))}
          </div>
        </fieldset>
      )}
    </div>
  );
}
