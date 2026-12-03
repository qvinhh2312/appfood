"use client";

import { ArrowLeft, Navigation, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { TagCatalog } from "@/lib/api";
import type { LatLng } from "@/lib/distance";
import type { Row } from "@/lib/explore";
import { formatDistance } from "@/lib/geo";
import { PLATFORM } from "@/lib/mentions";
import { photoUrl } from "@/lib/reviews";
import { KINDS } from "./kinds";
import { Preference } from "./Preference";
import { Reviews } from "./Reviews";
import { Rating } from "./Stars";

function Opening({ row }: { row: Row }) {
  if (row.isOpen === null) return <span className="text-muted-foreground">Chưa rõ giờ mở cửa</span>;
  if (!row.isOpen) return <span className="font-medium text-muted-foreground">Đã đóng cửa</span>;
  return <span className="font-medium text-open">Đang mở</span>;
}

/** Dữ liệu đoán phải ghi là đoán. */
const matchedText = (row: Row) =>
  row.matched.map((m) => (row.guessed.includes(m) ? `${m} (đoán)` : m)).join(", ");

export type ListState = "loading" | "error" | "ready";

type ListProps = {
  rows: Row[];
  state: ListState;
  selectedId: string | null;
  /** Chỉ gợi ý có thứ tự mới đánh số. */
  numbered: boolean;
  onSelect: (id: string) => void;
  onReset: () => void;
  onRetry: () => void;
};

const SHOWN = 60;

function Notice({ title, text, action, onAction }: { title: string; text: string; action?: string; onAction?: () => void }) {
  return (
    <div className="space-y-2 px-4 py-2 text-center md:py-8">
      <p className="font-heading text-xl font-semibold">{title}</p>
      <p className="text-sm text-pretty text-muted-foreground">{text}</p>
      {action && (
        <Button className="h-11 px-5" onClick={onAction}>
          {action}
        </Button>
      )}
    </div>
  );
}

export function PlaceRows({ rows, state, selectedId, numbered, onSelect, onReset, onRetry }: ListProps) {
  if (state === "loading") return <Notice title="Đang tìm quán…" text="Đợi mình một chút." />;
  if (state === "error")
    return <Notice title="Không tải được danh sách" text="Kiểm tra mạng, hoặc máy chủ chưa chạy." action="Thử lại" onAction={onRetry} />;
  if (!rows.length)
    return (
      <Notice
        title="Chưa thấy quán nào"
        text="Thử gỡ bớt điều đang lọc. Mình mới có dữ liệu ở Cầu Giấy, Đống Đa và Hoàn Kiếm."
        action="Bỏ lọc"
        onAction={onReset}
      />
    );
  return (
    <ol>
      {rows.slice(0, SHOWN).map((row) => {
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
                {numbered && <span className="font-heading text-2xl leading-none font-bold">{row.rank}</span>}
                <Icon aria-hidden className={numbered ? "size-4" : "size-6"} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="font-heading truncate text-xl leading-snug font-semibold">{row.name}</span>
                  {row.distance !== null && <span className="shrink-0 text-sm text-muted-foreground">{formatDistance(row.distance)}</span>}
                </span>
                <span className="block truncate text-sm text-muted-foreground">
                  <span className="sr-only">{kind.label}. </span>
                  {row.address ?? "Chưa có địa chỉ"}
                </span>
                {row.rating !== null && (
                  <span className="block text-sm">
                    <Rating value={row.rating} count={row.reviews} />
                  </span>
                )}
                <span className="block truncate text-sm">
                  <Opening row={row} />
                  {row.sources > 0 && <span className="text-muted-foreground">, {row.sources} nguồn nhắc tới</span>}
                </span>
                {row.matched.length > 0 && <span className="mt-1 block text-sm font-medium text-open">Hợp: {matchedText(row)}</span>}
                {row.missed.length > 0 && <span className="block text-sm text-muted-foreground">Chưa thấy: {row.missed.join(", ")}</span>}
                {row.because.map((line) => (
                  <span key={line} className="mt-1 block text-sm font-medium text-pretty">
                    {line}
                  </span>
                ))}
                <span className="mt-1 block text-sm text-pretty text-muted-foreground">{row.why}</span>
              </span>
              {row.cover && <img src={photoUrl(row.cover)} alt="" loading="lazy" className="size-20 shrink-0 self-center rounded-[6px] object-cover" />}
            </button>
          </li>
        );
      })}
      {rows.length > SHOWN && (
        <li className="border-t border-border px-4 py-3 text-sm text-muted-foreground">
          Danh sách hiện {SHOWN} quán đầu. Chọn bán kính nhỏ hơn hoặc lọc theo loại để thấy sát hơn.
        </li>
      )}
    </ol>
  );
}

/** Điểm hợp được tính từ đâu, để người dùng tự cân. */
function Why({ row }: { row: Row }) {
  return (
    <section aria-label="Vì sao gợi ý" className="space-y-2 rounded-lg bg-muted p-3">
      <h3 className="font-heading text-lg font-semibold">
        Vì sao gợi ý: hạng {row.rank}, điểm hợp {row.score!.total}/100
      </h3>
      <p className="text-sm">{row.why}</p>
      {row.because.map((line) => (
        <p key={line} className="text-sm font-medium">
          {line}
        </p>
      ))}
      <ul className="space-y-1.5">
        {row.score!.parts.map((part) => (
          <li key={part.key} className="text-sm">
            <span className="flex justify-between gap-2">
              <span>
                {part.label} <span className="text-muted-foreground">(tính {Math.round(part.weight * 100)}%)</span>
              </span>
              <span className="font-semibold">{Math.round(part.value * 100)}/100</span>
            </span>
            <span aria-hidden className="block h-1.5 rounded-full bg-border">
              <span className="block h-full rounded-full bg-primary" style={{ width: `${Math.round(part.value * 100)}%` }} />
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

type DetailProps = {
  row: Row;
  back: boolean;
  catalog: TagCatalog | undefined;
  locate: () => Promise<LatLng>;
  onDirections: () => void;
  onClose: () => void;
};

export function PlaceDetailView({ row, back, catalog, locate, onDirections, onClose }: DetailProps) {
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
            <Icon aria-hidden className="size-4" /> {kind.label}
          </p>
        </div>
      </div>
      {row.cover && <img src={photoUrl(row.cover)} alt={`Ảnh tại ${row.name}`} className="h-44 w-full rounded-[6px] object-cover" />}
      {/* Điện thoại có các nút này ở đáy sheet. */}
      <div className="space-y-2 max-md:hidden">
        <Button className="enamel h-12 w-full gap-2 text-base font-semibold" onClick={onDirections}>
          <Navigation className="size-5" /> Chỉ đường
        </Button>
        {!back && <Preference id={row.id} />}
        <p className="text-sm text-muted-foreground">Chỉ đường đi từ vị trí của bạn, xem ngay trên bản đồ này.</p>
      </div>
      {row.score && <Why row={row} />}
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
        <dt className="text-muted-foreground">Mở cửa</dt>
        <dd>
          <Opening row={row} />
          {row.hours && <span>, {row.hours}</span>}
        </dd>
        <dt className="text-muted-foreground">Địa chỉ</dt>
        <dd>{row.address ?? "Chưa có địa chỉ"}</dd>
        {row.distance !== null && (
          <>
            <dt className="text-muted-foreground">Cách</dt>
            <dd>
              {formatDistance(row.distance)} đường chim bay từ {row.fromMe ? "chỗ bạn đứng" : "tâm vùng đang tìm"}
            </dd>
          </>
        )}
        {row.matched.length > 0 && (
          <>
            <dt className="text-muted-foreground">Hợp</dt>
            <dd className="font-medium text-open">{matchedText(row)}</dd>
          </>
        )}
        {row.missed.length > 0 && (
          <>
            <dt className="text-muted-foreground">Chưa thấy</dt>
            <dd>{row.missed.join(", ")}</dd>
          </>
        )}
      </dl>
      {row.tags.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="Đặc điểm">
          {row.tags.map((tag) => (
            <li key={tag}>
              <Badge variant="secondary" className="h-7 px-2.5 text-sm">
                {tag}
              </Badge>
            </li>
          ))}
        </ul>
      )}
      {row.mentions.length > 0 && (
        <section>
          <h3 className="font-heading text-lg font-semibold">Bài đăng nhắc tới quán</h3>
          <ul>
            {row.mentions.map((m) => (
              <li key={m.url}>
                <a href={m.url} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center text-sm text-link underline">
                  {PLATFORM[m.platform]}
                  {m.author ? `, ${m.author}` : ""}
                </a>
              </li>
            ))}
          </ul>
          <p className="text-sm text-muted-foreground">Ý kiến của người đăng, có thể là quảng cáo.</p>
        </section>
      )}
      <Reviews row={row} catalog={catalog} locate={locate} />
      <p className="text-sm text-muted-foreground">
        Dữ liệu từ OpenStreetMap và người nhập, cập nhật {new Date(row.updatedAt).toLocaleDateString("vi-VN")}.
      </p>
    </article>
  );
}
