"use client";

import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { comparePlaces, nearest, type Compared } from "@/lib/compare";
import type { Row } from "@/lib/explore";
import { formatDistance } from "@/lib/geo";
import { icon3d, iconKey } from "@/lib/icons";
import { KINDS } from "./kinds";
import { OriginForm, originLabel, type Distances } from "./Origin";
import { formatRating } from "./Stars";

type Line = { label: string; cells: React.ReactNode[] };

const none = (text: string) => <span className="text-muted-foreground">{text}</span>;

function opening({ place }: Compared) {
  if (place.is_open === null) return none("Chưa rõ giờ mở cửa");
  return (
    <>
      <span className={`block font-semibold ${place.is_open ? "text-open" : "text-muted-foreground"}`}>{place.is_open ? "Đang mở" : "Đã đóng cửa"}</span>
      {place.opening_hours && <span className="block text-muted-foreground">{place.opening_hours}</span>}
    </>
  );
}

/** Dữ liệu đoán phải ghi là đoán. */
function fit(row: Row) {
  if (!row.matched.length && !row.missed.length) return none("Chưa rõ");
  return (
    <>
      {row.matched.length > 0 && (
        <span className="block font-medium text-open">Hợp: {row.matched.map((m) => (row.guessed.includes(m) ? `${m} (đoán)` : m)).join(", ")}</span>
      )}
      {row.missed.length > 0 && <span className="block text-muted-foreground">Chưa thấy: {row.missed.join(", ")}</span>}
    </>
  );
}

function lines(rows: Row[], places: Compared[], from: string | null): Line[] {
  const closest = nearest(rows.map((r) => r.distance));
  const found: Line[] = [{ label: "Loại", cells: rows.map((r) => KINDS[r.kind].label) }];
  // Chưa nói đi từ đâu thì chưa so khoảng cách.
  if (from && rows.some((r) => r.distance !== null))
    found.push({
      label: `Cách ${from}, đường chim bay`,
      cells: rows.map((r, i) =>
        r.distance === null ? (
          none("Chưa rõ")
        ) : (
          <>
            {formatDistance(r.distance)}
            {closest === i && <span className="block font-semibold">Gần nhất</span>}
          </>
        ),
      ),
    });
  found.push(
    { label: "Giờ mở cửa", cells: places.map(opening) },
    {
      label: "Điểm đánh giá",
      cells: places.map(({ place }) => (place.rating === null ? none("Chưa có đánh giá") : `${formatRating(place.rating)} sao · ${place.review_count} lượt`)),
    },
    {
      label: "Mức đã trả",
      cells: places.map(({ profile }) => (profile.paid.length ? `${profile.paid[0].label} · ${profile.paid[0].count} người ghi` : none("Chưa ai ghi"))),
    },
  );
  if (rows.some((r) => r.matched.length || r.missed.length)) found.push({ label: "Điều bạn đang tìm", cells: rows.map(fit) });
  if (places.some(({ place }) => place.recent_sources > 0))
    found.push({
      label: "Được nhắc trong 30 ngày",
      cells: places.map(({ place }) => (place.recent_sources ? `${place.recent_sources} người đăng` : none("Chưa thấy"))),
    });
  found.push({ label: "Địa chỉ", cells: places.map(({ place }) => place.address ?? none("Chưa có địa chỉ")) });
  return found;
}

type Props = {
  /** Đúng thứ tự người dùng chọn. */
  rows: Row[];
  distances?: Distances;
  onClose: () => void;
  onOpen: (id: string) => void;
};

export function CompareDialog({ rows, distances, onClose, onOpen }: Props) {
  const [changing, setChanging] = useState(false);
  const origin = distances?.origin ?? null;
  const ids = rows.map((r) => r.id);
  const result = useQuery({ queryKey: ["compare", ids], queryFn: () => comparePlaces(ids) });
  const data = result.data;
  const criteria: Line[] = data
    ? data.criteria.map((c) => ({
        label: c.label,
        cells: data.places.map(({ profile }) => {
          const tally = profile.criteria.find((t) => t.code === c.code);
          return tally ? `${tally.good} khen · ${tally.bad} chê` : none("Chưa ai chấm");
        }),
      }))
    : [];
  const section = (line: Line) => (
    <tbody key={line.label}>
      <tr>
        <th colSpan={rows.length} scope="colgroup" className="px-1 pt-3 pb-1 text-left text-sm font-semibold">
          {line.label}
        </th>
      </tr>
      <tr>
        {line.cells.map((cell, i) => (
          <td key={ids[i]} className="rounded-xl bg-muted px-2 py-2 align-top text-sm break-words">
            {cell}
          </td>
        ))}
      </tr>
    </tbody>
  );
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent showCloseButton={false} className="flex max-h-[92dvh] max-w-[calc(100%-1rem)] flex-col gap-2 rounded-3xl p-3 sm:max-w-2xl">
        <div className="flex items-center justify-between gap-2 pl-1">
          <DialogTitle className="font-heading text-xl leading-snug font-bold">So sánh {rows.length} quán</DialogTitle>
          <Button variant="ghost" className="size-11 shrink-0 rounded-full" aria-label="Đóng bảng so sánh" onClick={onClose}>
            <X className="size-5" />
          </Button>
        </div>
        <DialogDescription className="px-1 text-sm">Chỉ ghi số liệu đang có, mình không chấm quán nào hơn.</DialogDescription>
        {!data ? (
          <div className="space-y-2 py-6 text-center">
            <p role={result.isError ? "alert" : "status"} className="text-base">
              {result.isError ? result.error.message : "Đang lấy số liệu…"}
            </p>
            {result.isError && (
              <Button className="h-11 px-5" onClick={() => void result.refetch()}>
                Thử lại
              </Button>
            )}
          </div>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {distances && (!origin || changing) ? (
              <section aria-label="Điểm đi" className="mb-2 space-y-2 rounded-2xl border border-border p-3">
                <h3 className="font-heading text-lg font-semibold">Bạn di chuyển từ đâu?</h3>
                <OriginForm distances={distances} onDone={() => setChanging(false)} />
              </section>
            ) : (
              distances && (
                <button type="button" onClick={() => setChanging(true)} className="min-h-11 px-1 text-left text-sm font-semibold text-link">
                  Đang đo từ {originLabel(origin!)} · Đổi
                </button>
              )
            )}
            <table className="w-full table-fixed border-separate border-spacing-x-1 border-spacing-y-0">
              <thead>
                <tr>
                  {rows.map((row) => (
                    <th key={row.id} scope="col" className="sticky top-0 bg-popover px-1 pb-1 text-left align-top">
                      <img src={icon3d(iconKey(row.kind, row.name))} alt="" width={32} height={32} className="icon3d size-8" />
                      <span className="font-heading line-clamp-3 text-base leading-snug font-semibold break-words">{row.name}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              {lines(rows, data.places, origin && originLabel(origin)).map(section)}
              {criteria.length > 0 ? (
                criteria.map(section)
              ) : (
                <tbody>
                  <tr>
                    <td colSpan={rows.length} className="px-1 pt-3 text-sm text-muted-foreground">
                      Chưa quán nào được chấm theo tiêu chí.
                    </td>
                  </tr>
                </tbody>
              )}
              <tfoot>
                <tr>
                  {rows.map((row) => (
                    <td key={row.id} className="pt-3">
                      <Button variant="outline" className="h-11 w-full rounded-full px-2 text-sm" aria-label={`Xem quán ${row.name}`} onClick={() => onOpen(row.id)}>
                        Xem quán
                      </Button>
                    </td>
                  ))}
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
