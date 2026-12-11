"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Check, Columns2, Flag, ImageOff, MapPinOff, Navigation, Newspaper, Share2, X } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAccount } from "@/lib/account";
import type { TagCatalog } from "@/lib/api";
import { MAX_COMPARE, MIN_COMPARE, togglePick } from "@/lib/compare";
import type { LatLng } from "@/lib/distance";
import { fullAddress, NO_REVIEWS, type Row } from "@/lib/explore";
import { SOURCE_SHOWN } from "@/lib/field";
import { formatDistance } from "@/lib/geo";
import { icon3d, iconKey } from "@/lib/icons";
import { PLATFORM } from "@/lib/mentions";
import { getReviews, photoUrl } from "@/lib/reviews";
import { logTouch } from "@/lib/searchLog";
import { CompareDialog } from "./Compare";
import { existenceNote, sourceNote } from "@/lib/reliability";
import { ReportDialog } from "./ReportDialog";
import { KINDS } from "./kinds";
import { ListButton } from "./ListPicker";
import { OriginBar, type Distances } from "./Origin";
import { KeptNote } from "./Note";
import { ActionPills } from "./Preference";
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
  /** Có thì danh sách nói km tính từ đâu và cho người dùng chọn điểm đi. */
  distances?: Distances;
  /** Thêm dưới mỗi quán, ngoài vùng chạm mở chi tiết. */
  below?: (row: Row) => React.ReactNode;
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

export function PlaceRows({ rows, state, selectedId, numbered, onSelect, onReset, onRetry, distances, below }: ListProps) {
  /** Đang chọn quán để so sánh; null là xem danh sách bình thường. */
  const [picked, setPicked] = useState<string[] | null>(null);
  const [comparing, setComparing] = useState(false);
  // Lọc lại danh sách thì quán không còn thấy cũng thôi được chọn.
  const chosen = (picked ?? []).flatMap((id) => rows.find((r) => r.id === id) ?? []);
  if (state === "loading") return <Notice title="Đang tìm quán…" text="Đợi mình một chút." />;
  if (state === "error")
    return <Notice title="Không tải được danh sách" text="Kiểm tra mạng, hoặc máy chủ chưa chạy." action="Thử lại" onAction={onRetry} />;
  if (!rows.length)
    return (
      <Notice
        title="Chưa thấy quán nào"
        text="Thử gỡ bớt điều đang lọc, hoặc chọn khu khác ở thanh tìm kiếm."
        action="Bỏ lọc"
        onAction={onReset}
      />
    );
  const picking = picked !== null;
  const ids = chosen.map((r) => r.id);
  return (
    <>
      {picking ? (
        <div className="sticky top-0 z-10 flex items-center gap-1 border-b border-border bg-card py-1.5 pr-3 pl-4">
          <p role="status" className="min-w-0 flex-1 text-sm font-medium">
            {chosen.length < MIN_COMPARE ? `Chạm ${MIN_COMPARE} đến ${MAX_COMPARE} quán` : `Đã chọn ${chosen.length}${chosen.length === MAX_COMPARE ? ", tối đa" : ""}`}
          </p>
          <Button variant="ghost" className="h-11 px-3" onClick={() => setPicked(null)}>
            Thôi
          </Button>
          <Button className="h-11 rounded-full px-4" disabled={chosen.length < MIN_COMPARE} onClick={() => setComparing(true)}>
            So sánh
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-x-3 px-4">
          {distances && <OriginBar distances={distances} />}
          {rows.length >= MIN_COMPARE && (
            <button type="button" onClick={() => setPicked([])} className="ml-auto flex h-11 shrink-0 items-center gap-1.5 text-sm font-semibold text-link">
              <Columns2 aria-hidden className="size-4" /> So sánh quán
            </button>
          )}
        </div>
      )}
      {comparing && chosen.length >= MIN_COMPARE && (
        <CompareDialog
          rows={chosen}
          distances={distances}
          onClose={() => setComparing(false)}
          onOpen={(id) => {
            setComparing(false);
            setPicked(null);
            onSelect(id);
          }}
        />
      )}
      <ol>
        {rows.slice(0, SHOWN).map((row) => {
          const kind = KINDS[row.kind];
          const on = ids.includes(row.id);
          const full = !on && ids.length === MAX_COMPARE;
          return (
            <li key={row.id} className="border-t border-border first:border-t-0">
              <button
                type="button"
                aria-current={(!picking && row.id === selectedId) || undefined}
                aria-pressed={picking ? on : undefined}
                aria-disabled={full || undefined}
                onClick={() => (picking ? setPicked(togglePick(ids, row.id)) : onSelect(row.id))}
                className={`flex w-full gap-3 px-4 py-3 text-left hover:bg-muted focus-visible:bg-muted ${
                  (picking ? on : row.id === selectedId) ? "bg-muted" : ""
                } ${full ? "opacity-60" : ""}`}
              >
                <span className="relative mt-0.5 flex size-12 shrink-0 items-center justify-center rounded-full bg-muted">
                  <img src={icon3d(iconKey(row.kind, row.name))} alt="" width={34} height={34} loading="lazy" className="icon3d size-[34px]" />
                  {picking ? (
                    <span aria-hidden className={`absolute -top-1 -left-1 flex size-6 items-center justify-center rounded-full border-2 ${on ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground bg-card"}`}>
                      {on && <Check className="size-4" />}
                    </span>
                  ) : numbered ? (
                    <span className="font-heading absolute -top-1 -left-1 flex h-6 min-w-6 items-center justify-center rounded-full bg-pink px-1.5 text-sm leading-none font-bold text-pink-foreground">{row.rank}</span>
                  ) : (
                    <span aria-hidden className={`absolute top-0 right-0 size-3.5 rounded-full border-2 border-card ${kind.plate}`} />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="font-heading line-clamp-2 text-lg font-semibold">{row.name}</span>
                    {row.distance !== null && <span className="shrink-0 text-sm text-muted-foreground">{formatDistance(row.distance)}</span>}
                  </span>
                  {/* Một dòng để quyết nhanh: sao, đang mở hay không; địa chỉ xuống dưới. */}
                  <span className="flex flex-wrap items-center gap-x-3 text-sm">
                    {row.rating !== null && <Rating value={row.rating} count={row.reviews} />}
                    <Opening row={row} />
                    {row.notes.includes(NO_REVIEWS) && <span className="text-muted-foreground">{NO_REVIEWS}</span>}
                    {row.sources > 0 && <span className="text-muted-foreground">{row.sources} nguồn nhắc tới</span>}
                  </span>
                  <span className="block truncate text-sm text-muted-foreground">
                    <span className="sr-only">{kind.label}. </span>
                    {row.address ?? "Chưa có địa chỉ"}
                  </span>
                  {row.matched.length > 0 && <span className="mt-1 block text-sm font-medium text-open">Hợp: {matchedText(row)}</span>}
                  {row.missed.length > 0 && <span className="block text-sm text-muted-foreground">Chưa thấy: {row.missed.join(", ")}</span>}
                  {row.friend && (
                    <span className="mt-1 block text-sm font-medium italic">
                      {row.friend.name} đã chấm
                    </span>
                  )}
                  {row.honour && <Honour row={row} />}
                  {[...row.because, ...row.notes.filter((note) => note !== NO_REVIEWS)].map((line) => (
                    <span key={line} className="mt-1 block text-sm font-medium text-pretty">
                      {line}
                    </span>
                  ))}
                  {row.why && <span className="mt-1 block text-sm text-pretty text-muted-foreground">{row.why}</span>}
                </span>
                {row.cover && <img src={photoUrl(row.cover)} alt="" loading="lazy" className="size-20 shrink-0 self-center rounded-xl object-cover" />}
              </button>
              {!picking && below?.(row)}
            </li>
          );
        })}
        {rows.length > SHOWN && (
          <li className="border-t border-border px-4 py-3 text-sm text-muted-foreground">
            Danh sách hiện {SHOWN} quán đầu. Chọn bán kính nhỏ hơn hoặc lọc theo loại để thấy sát hơn.
          </li>
        )}
      </ol>
    </>
  );
}

/** Lời vinh danh đi cùng chấm phát sáng của quán trên bản đồ. */
export function Honour({ row }: { row: Row }) {
  return (
    <span className="mt-1 flex items-start gap-2.5 text-sm font-medium text-pretty">
      <span aria-hidden className="glow-dot mt-0.5 ml-1.5 shrink-0" style={{ "--glow": KINDS[row.kind].glow } as React.CSSProperties} />
      {row.honour}
    </span>
  );
}

const decimal = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 2 });

/** Điểm đánh giá của quán theo từng tiêu chí, kèm số lượt nói về tiêu chí đó. */
function Criteria({ quality }: { quality: NonNullable<NonNullable<Row["score"]>["quality"]> }) {
  return (
    <div className="space-y-1 border-t border-border pt-2 text-sm">
      <h4 className="font-semibold">
        Điểm đánh giá theo tiêu chí: {decimal(quality.score)}/5, từ {quality.reviews} đánh giá
      </h4>
      <table className="w-full">
        <caption className="sr-only">Điểm từng tiêu chí</caption>
        <tbody>
          {quality.parts.map((part) => (
            <tr key={part.label} className="align-top">
              <th scope="row" className="py-0.5 pr-2 text-left font-normal">
                {part.label}
                {part.importance > 1 && <span className="font-medium"> (bạn chọn)</span>}
              </th>
              <td className="py-0.5 pr-2 text-right font-semibold whitespace-nowrap">{decimal(part.score)}</td>
              <td className="py-0.5 text-right whitespace-nowrap text-muted-foreground">{part.reviews} lượt</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-pretty text-muted-foreground">
        Ít lượt thì điểm nằm gần mức chung {decimal(quality.mean)} (như có sẵn {decimal(quality.prior_count)} đánh giá ở mức đó).
      </p>
    </div>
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
      {row.rating !== null && (
        <p className="text-sm">
          <Rating value={row.rating} count={row.reviews} />
        </p>
      )}
      {[...row.because, ...row.notes].map((line) => (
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
      {row.score!.quality && <Criteria quality={row.score!.quality} />}
    </section>
  );
}

type DetailProps = {
  row: Row;
  back: boolean;
  catalog: TagCatalog | undefined;
  locate: () => Promise<LatLng>;
  distances: Distances;
  onDirections: () => void;
  onClose: () => void;
  onPerson: (id: string) => void;
};

const scrollTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });

/** Việc làm ngay với quán, nổi ở đáy thẻ. */
export function PlaceActions({ row, onDirections }: { row: Row; onDirections: () => void }) {
  const [copied, setCopied] = useState<string | null>(null);
  const share = async () => {
    const url = `${location.origin}/?quan=${encodeURIComponent(row.id)}`;
    logTouch(row.id, "share");
    try {
      if (navigator.share) return await navigator.share({ title: row.name, url });
      await navigator.clipboard.writeText(url);
      setCopied("Đã chép link");
    } catch (failed) {
      if ((failed as Error).name !== "AbortError") setCopied(url);
    }
  };
  return (
    <div className="px-1 py-1">
      {copied && (
        <p role="status" className="px-2 text-sm break-all">
          {copied}
        </p>
      )}
      <ActionPills key={row.id} id={row.id}>
        <Button className="h-12 min-w-0 flex-1 gap-1.5 rounded-full px-3 text-sm font-semibold" onClick={onDirections}>
          <Navigation aria-hidden className="size-4" /> Chỉ đường
        </Button>
        <Button variant="outline" className="h-12 min-w-0 flex-1 gap-1.5 rounded-full px-3 text-sm" onClick={() => void share()}>
          <Share2 aria-hidden className="size-4" /> Chia sẻ
        </Button>
      </ActionPills>
    </div>
  );
}

/** Ảnh người đánh giá đã gửi, bài được thấy hữu ích và viết cụ thể đứng trước; chưa có thì nói. */
function Photos({ row }: { row: Row }) {
  const account = useAccount();
  const reviews = useQuery({ queryKey: ["reviews", row.id, account?.id], queryFn: () => getReviews(row.id) });
  const found = reviews.data?.flatMap((r) => r.photos) ?? [];
  const names = [...new Set(found.length ? found : row.cover ? [row.cover] : [])].slice(0, 12);
  if (!names.length)
    return (
      <p className="flex h-20 items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-input text-sm text-muted-foreground">
        <ImageOff aria-hidden className="size-5" /> Chưa có ảnh từ người đã đến
      </p>
    );
  return (
    <ul aria-label="Ảnh từ người đã đến" className="no-scrollbar -mx-4 flex snap-x gap-2 overflow-x-auto px-4" data-vaul-no-drag>
      {names.map((name, i) => (
        <li key={name} className="shrink-0 snap-start">
          <img src={photoUrl(name)} alt={`Ảnh ${i + 1} tại ${row.name}`} loading="lazy" className={`h-48 rounded-2xl object-cover ${i === 0 ? "w-56" : "w-40"}`} />
        </li>
      ))}
    </ul>
  );
}

/** Nói thẳng là chưa ai kiểm, và cho người đang đứng đó báo trong một chạm. */
function Existence({ row }: { row: Row }) {
  const [open, setOpen] = useState(false);
  const note = existenceNote({ verified_at: row.verifiedAt, reviews: row.reviews, source: row.source, origin: row.origin, sourceCount: row.sourceCount });
  if (!note) return null;
  return (
    <div className="text-sm">
      <p className="text-pretty text-muted-foreground">{note}</p>
      <button type="button" onClick={() => setOpen(true)} className="flex h-11 items-center gap-2 font-semibold text-link">
        <MapPinOff aria-hidden className="size-4" /> Tới nơi không thấy? Báo mình
      </button>
      {open && <ReportDialog kind="place" id={row.id} title={`Không thấy ${row.name}?`} initial="closed" note="Người quản trị kiểm lại rồi mới ẩn, nên nơi này chưa biến mất ngay." onClose={() => setOpen(false)} />}
    </div>
  );
}

/** Ai cũng báo được, không cần đăng nhập. */
function Wrong({ row }: { row: Row }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="!mt-1 flex h-11 items-center gap-2 text-sm font-semibold text-link">
        <Flag aria-hidden className="size-4" /> Thông tin sai? Báo cho mình
      </button>
      {open && <ReportDialog kind="place" id={row.id} title={`Báo sai về ${row.name}`} note="Mình kiểm lại rồi mới sửa, nên thông tin chưa đổi ngay." onClose={() => setOpen(false)} />}
    </>
  );
}

export function PlaceDetailView({ row, back, catalog, locate, distances, onDirections, onClose, onPerson }: DetailProps) {
  const kind = KINDS[row.kind];
  return (
    <article className="px-4 pt-1">
      <div className="space-y-4 pb-5">
        <header className="flex items-center gap-2">
          <Button variant="ghost" className="-ml-3 size-11 shrink-0 rounded-full" onClick={onClose} aria-label={back ? "Về danh sách" : "Đóng"}>
            {back ? <ArrowLeft className="size-6" /> : <X className="size-6" />}
          </Button>
          <img src={icon3d(iconKey(row.kind, row.name))} alt="" width={48} height={48} className="icon3d size-12 shrink-0" />
          <h2 className="font-heading min-w-0 text-xl leading-[1.35] font-bold break-words uppercase">{row.name}</h2>
        </header>
        <div className="!mt-2 space-y-1">
          <p className="text-base">{row.rating !== null ? <Rating value={row.rating} count={row.reviews} /> : <span className="text-muted-foreground">Chưa có điểm đánh giá</span>}</p>
          <p className="text-base font-semibold text-pretty">{fullAddress(row.address, row.ward)}</p>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <span className="flex items-center gap-1.5 font-semibold">
              <span aria-hidden className={`size-3 rounded-full ${kind.plate}`} /> {kind.label}
            </span>
            <span>
              <Opening row={row} />
              {row.hours && <span className="text-muted-foreground">, {row.hours}</span>}
            </span>
          </p>
          <OriginBar
            distances={distances}
            text={row.distance === null ? "Bạn đi từ đâu?" : `Cách ${formatDistance(row.distance)} đường chim bay từ ${row.from ?? distances.centre ?? "điểm đang tìm"} · Đổi`}
          />
          {row.matched.length > 0 && <p className="text-sm font-medium text-open">Hợp: {matchedText(row)}</p>}
          {row.missed.length > 0 && <p className="text-sm text-muted-foreground">Chưa thấy: {row.missed.join(", ")}</p>}
          {row.mentions.length > 0 && (
            <button type="button" onClick={() => scrollTo("bai-dang")} className="flex h-11 items-center gap-2 text-sm font-semibold text-link">
              <Newspaper aria-hidden className="size-4" /> {row.mentions.length} bài đăng nhắc tới quán
            </button>
          )}
        </div>
        <Existence key={row.id} row={row} />
        <Photos row={row} />
        {row.honour && (
          <div className="-rotate-1 rounded-2xl bg-pink px-3 pt-1 pb-2 text-pink-foreground">
            <Honour row={row} />
          </div>
        )}
        <Reviews row={row} catalog={catalog} locate={locate} onPerson={onPerson} />
        {row.score && <Why row={row} />}
        {row.tags.length > 0 && (
          <ul className="flex flex-wrap gap-2" aria-label="Đặc điểm">
            {row.tags.map((tag) => (
              <li key={tag}>
                <Badge variant="secondary" className="h-7 rounded-full px-3 text-sm">
                  {tag}
                </Badge>
              </li>
            ))}
          </ul>
        )}
        <div>
          <ListButton key={row.id} id={row.id} />
          <KeptNote id={row.id} />
        </div>
        {row.mentions.length > 0 && (
          <section id="bai-dang">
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
        <p className="text-sm text-muted-foreground">
          Dữ liệu từ {sourceNote({ source: row.source, origin: row.origin, source_date: row.sourceDate, data_updated_at: row.updatedAt })}.
          {row.verifiedAt && ` Mình kiểm ngày ${new Date(row.verifiedAt).toLocaleDateString("vi-VN")}${row.verifySource ? ` (${SOURCE_SHOWN[row.verifySource]})` : ""}.`} Chỉ đường đi ngay trên bản đồ này.
        </p>
        <Wrong key={row.id} row={row} />
      </div>
      {/* Điện thoại có các nút này ở đáy sheet. */}
      <div className="sticky bottom-0 -mx-4 border-t border-border bg-card px-2 max-md:hidden">
        <PlaceActions row={row} onDirections={onDirections} />
      </div>
    </article>
  );
}
