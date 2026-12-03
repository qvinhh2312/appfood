"use client";

import { ArrowLeft, ImageOff, Star, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Row } from "@/lib/explore";
import { formatDistance } from "@/lib/geo";
import { KINDS } from "./kinds";

function Stars({ row }: { row: Row }) {
  if (row.rating === null) return <span className="text-muted-foreground">Chưa có đánh giá</span>;
  return (
    <span className="inline-flex items-center gap-1">
      <Star aria-hidden className="size-3.5 fill-sign text-sign" />
      <b className="font-semibold">{row.rating.toFixed(1).replace(".", ",")}</b>
      <span className="text-muted-foreground">({row.reviews} lượt)</span>
    </span>
  );
}

function Opening({ row }: { row: Row }) {
  if (row.isOpen === null) return <span className="text-muted-foreground">Chưa rõ giờ mở cửa</span>;
  if (!row.isOpen) return <span className="font-medium text-muted-foreground">Đã đóng cửa</span>;
  return <span className="font-medium text-open">Đang mở</span>;
}

type ListProps = {
  rows: Row[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onReset: () => void;
  /** Điểm đang tìm nằm ngoài vùng có dữ liệu. */
  outside: boolean;
};

export function PlaceRows({ rows, selectedId, onSelect, onReset, outside }: ListProps) {
  if (!rows.length) {
    return (
      <div className="space-y-2 px-4 py-2 text-center md:py-8">
        <p className="font-heading text-xl font-semibold">Chưa thấy quán nào</p>
        <p className="text-sm text-pretty text-muted-foreground">
          {outside ? "Mình mới có dữ liệu mẫu ở Cầu Giấy." : "Thử gỡ bớt điều đang lọc hoặc chọn vùng rộng hơn."}
        </p>
        <Button className="h-11 px-5" onClick={onReset}>
          {outside ? "Xem Cầu Giấy" : "Bỏ lọc"}
        </Button>
      </div>
    );
  }
  return (
    <ol>
      {rows.map((row) => {
        const kind = KINDS[row.kind];
        const Icon = kind.icon;
        return (
          <li key={row.id} className="border-t border-border first:border-t-0">
            <button
              type="button"
              aria-current={row.id === selectedId || undefined}
              onClick={() => onSelect(row.id)}
              className={`flex w-full gap-3 px-4 py-3 text-left hover:bg-muted focus-visible:bg-muted ${
                row.id === selectedId ? "bg-muted" : ""
              }`}
            >
              <span className={`enamel flex w-11 shrink-0 flex-col items-center justify-center gap-0.5 self-stretch py-1.5 ${kind.plate}`}>
                <span className="font-heading text-2xl leading-none font-bold">{row.rank}</span>
                <Icon aria-hidden className="size-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="font-heading truncate text-xl leading-snug font-semibold">{row.name}</span>
                  {row.distance !== null && (
                    <span className="shrink-0 text-sm text-muted-foreground">{formatDistance(row.distance)}</span>
                  )}
                </span>
                <span className="block text-sm">
                  <Stars row={row} />
                </span>
                <span className="block truncate text-sm">
                  <span className="sr-only">{kind.label}. </span>
                  <Opening row={row} />
                  {row.price && <span className="text-muted-foreground">, {row.price}</span>}
                </span>
                {row.matched.length > 0 && (
                  <span className="mt-1 block text-sm font-medium text-open">Hợp: {row.matched.join(", ")}</span>
                )}
                {row.missed.length > 0 && (
                  <span className="block text-sm text-muted-foreground">Chưa thấy: {row.missed.join(", ")}</span>
                )}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

type DetailProps = { row: Row; back: boolean; onClose: () => void };

export function PlaceDetailView({ row, back, onClose }: DetailProps) {
  const kind = KINDS[row.kind];
  const Icon = kind.icon;
  return (
    <article className="space-y-4 px-4 pt-1 pb-6">
      <div className="flex items-start gap-2">
        <Button variant="ghost" className="size-11 shrink-0" onClick={onClose} aria-label={back ? "Về danh sách" : "Đóng"}>
          {back ? <ArrowLeft className="size-5" /> : <X className="size-5" />}
        </Button>
        <div className={`enamel min-w-0 flex-1 px-3 py-2 ${kind.plate}`}>
          <h2 className="font-heading text-2xl leading-tight font-bold">{row.name}</h2>
          <p className="flex items-center gap-1.5 text-sm font-medium">
            <Icon aria-hidden className="size-4" /> {kind.label}, hạng {row.rank} trong danh sách
          </p>
        </div>
      </div>
      <div className="flex items-center justify-between gap-2">
        <p className="text-base">
          <Stars row={row} />
        </p>
        <span className="shrink-0 rounded-[2px] bg-sign px-1.5 py-0.5 text-sm font-semibold text-sign-foreground">Dữ liệu mẫu</span>
      </div>
      {row.missed.length > 0 && <p className="text-sm text-muted-foreground">Chưa thấy: {row.missed.join(", ")}</p>}
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
        <dt className="text-muted-foreground">Mở cửa</dt>
        <dd>
          <Opening row={row} />
          {row.hours && <span>, {row.hours}</span>}
        </dd>
        <dt className="text-muted-foreground">Giá</dt>
        <dd>{row.price ?? "Chưa có"}</dd>
        <dt className="text-muted-foreground">Địa chỉ</dt>
        <dd>
          {row.address}, {row.district}
        </dd>
        {row.distance !== null && (
          <>
            <dt className="text-muted-foreground">Cách</dt>
            <dd>{formatDistance(row.distance)} đường chim bay từ điểm của bạn</dd>
          </>
        )}
      </dl>
      {row.tags.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="Đặc điểm">
          {row.tags.map((tag) => (
            <li key={tag}>
              <Badge variant={row.matched.includes(tag) ? "default" : "secondary"} className="h-7 px-2.5 text-sm">
                {tag}
              </Badge>
            </li>
          ))}
        </ul>
      )}
      <section className="rounded-lg border border-dashed border-border p-4 text-center">
        <ImageOff aria-hidden className="mx-auto size-6 text-muted-foreground" />
        <h3 className="mt-1 text-sm font-semibold">Chưa có ảnh và đánh giá tại quán</h3>
        <p className="text-sm text-muted-foreground">Viết đánh giá kèm ảnh sẽ có ở đợt sau.</p>
      </section>
      <p className="text-sm text-muted-foreground">Quán, số sao và lượt đánh giá trên màn này là dữ liệu mẫu.</p>
    </article>
  );
}
