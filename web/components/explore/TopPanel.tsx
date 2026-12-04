"use client";

import { ArrowLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { Row } from "@/lib/explore";
import { GROUPS, PERIODS, TOP_DISTRICTS, type Group, type Period, type Scope } from "@/lib/top";
import { KINDS } from "./kinds";
import { Honour, type ListState } from "./Places";
import { Rating } from "./Stars";

type Props = {
  /** null: chưa chọn mục nào. */
  group: Group | null;
  period: Period;
  scope: Scope;
  /** Tên vùng điểm đang xem ("Quanh ghim, 5 km"); null khi đang xem theo quận. */
  here: string | null;
  rows: Row[];
  state: ListState;
  selectedId: string | null;
  onGroup: (group: Group | null) => void;
  onPeriod: (period: Period) => void;
  onScope: (scope: Scope) => void;
  onSelect: (id: string) => void;
  onRetry: () => void;
};

/** Bước 1: chọn mục muốn xem. */
function Categories({ onGroup }: Pick<Props, "onGroup">) {
  return (
    <div className="pb-3">
      <div className="px-4 pb-3">
        <h1 className="font-heading text-2xl font-bold">Xếp hạng</h1>
        <p className="text-muted-foreground">Bạn muốn xem bảng của mục nào?</p>
      </div>
      <ul aria-label="Mục xếp hạng">
        {GROUPS.map((g) => {
          const { plate, icon: Icon } = KINDS[g.kind];
          return (
            <li key={g.key} className="border-t border-border">
              <button type="button" onClick={() => onGroup(g.key)} className="flex min-h-16 w-full items-center gap-3 px-4 py-2 text-left hover:bg-muted focus-visible:bg-muted">
                <span className={`enamel flex size-11 shrink-0 items-center justify-center ${plate}`}>
                  <Icon aria-hidden className="size-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="font-heading block text-xl font-semibold">{g.label}</span>
                  {g.note && <span className="block text-sm text-muted-foreground">{g.note}</span>}
                </span>
                <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground" />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Ranks({ rows, selectedId, onSelect }: Pick<Props, "rows" | "selectedId" | "onSelect">) {
  return (
    <ol>
      {rows.map((row) => (
        <li key={row.id} className="border-t border-border">
          <button
            type="button"
            aria-current={row.id === selectedId || undefined}
            onClick={() => onSelect(row.id)}
            className={`flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-muted focus-visible:bg-muted ${row.id === selectedId ? "bg-muted" : ""}`}
          >
            {/* Ba hạng đầu là biển men, còn lại chỉ viền, để nhìn là biết ai dẫn đầu. */}
            <span
              className={`font-heading flex size-11 shrink-0 items-center justify-center text-2xl font-bold ${
                row.rank <= 3 ? `enamel ${KINDS[row.kind].plate}` : "rounded-xl border-2 border-border"
              }`}
            >
              {row.rank}
            </span>
            <span className="min-w-0 flex-1">
              <span className="font-heading line-clamp-2 text-lg font-semibold">{row.name}</span>
              <span className="block text-sm">
                {row.rating === null ? <span className="text-muted-foreground">Chưa có sao</span> : <Rating value={row.rating} count={row.reviews} />}
              </span>
              <span className="block truncate text-sm text-muted-foreground">{row.address ?? "Chưa có địa chỉ"}</span>
              {row.honour && <Honour row={row} />}
              <span className="block text-sm text-pretty text-muted-foreground">{row.why}</span>
            </span>
            <span className="flex shrink-0 flex-col items-end">
              <span className="font-heading text-2xl font-bold tabular-nums">{row.points}</span>
              <span className="text-sm text-muted-foreground">điểm</span>
            </span>
          </button>
        </li>
      ))}
    </ol>
  );
}

/** Chọn mục trước, rồi mới xem bảng theo thời gian và khu vực. */
export function TopPanel(props: Props) {
  const { group, period, scope, here, rows, state, selectedId, onGroup, onPeriod, onScope, onSelect, onRetry } = props;
  if (!group) return <Categories onGroup={onGroup} />;
  const current = GROUPS.find((g) => g.key === group)!;
  const { plate, icon: Icon } = KINDS[current.kind];
  const span = PERIODS.find((p) => p.key === period)!.span;
  const where = scope === "here" ? "quanh vùng đang chọn" : scope === "ha_noi" ? "ở Hà Nội" : `ở ${TOP_DISTRICTS.find((d) => d.key === scope)!.name}`;
  return (
    <div className="pb-3">
      <div className="space-y-3 px-4 pb-3">
        <div className="flex items-center gap-2">
          <Button variant="ghost" className="-ml-2 size-11 shrink-0" onClick={() => onGroup(null)} aria-label="Về các mục xếp hạng">
            <ArrowLeft className="size-5" />
          </Button>
          <h1 className={`enamel font-heading flex min-h-11 min-w-0 flex-1 items-center gap-2 px-3 text-xl font-bold ${plate}`}>
            <Icon aria-hidden className="size-5 shrink-0" />
            <span className="truncate">Xếp hạng {current.label}</span>
          </h1>
        </div>
        <ToggleGroup type="single" value={period} onValueChange={(v) => v && onPeriod(v as Period)} variant="outline" spacing={2} className="grid w-full grid-cols-3" aria-label="Khoảng thời gian">
          {PERIODS.map((p) => (
            <ToggleGroupItem key={p.key} value={p.key} className="h-11 w-full text-base data-[state=on]:border-primary data-[state=on]:bg-primary data-[state=on]:text-primary-foreground">
              {p.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <label className="flex items-center gap-3">
          <span className="shrink-0 font-medium">Khu vực</span>
          {/* select của hệ điều hành: dễ chọn bằng một tay, thêm bao nhiêu khu cũng cuộn được. */}
          <select value={scope} onChange={(e) => onScope(e.target.value as Scope)} className="h-11 min-w-0 flex-1 rounded-lg border border-input bg-card px-2 text-base text-card-foreground">
            <option value="ha_noi">Cả Hà Nội</option>
            {TOP_DISTRICTS.map((d) => (
              <option key={d.key} value={d.key}>
                {d.name}
              </option>
            ))}
            {here && <option value="here">{here}</option>}
          </select>
        </label>
        <details className="text-sm text-muted-foreground">
          <summary className="flex min-h-11 cursor-pointer items-center font-medium text-link">Điểm tính thế nào?</summary>
          <p className="text-pretty">
            Tính {span}: mỗi lượt xem 1, hỏi đường 2, lưu 3, đánh giá từ 4 sao 4.
            {period === "all" && " Lượt lưu chỉ được giữ 180 ngày."}
            {current.note && " Nhà hàng và quán ăn đang chia theo tên quán."}
            {scope === "ha_noi" ? " Dữ liệu hiện mới có Cầu Giấy, Đống Đa, Hoàn Kiếm." : scope !== "here" && " Ranh quận là vòng tròn gần đúng."}
          </p>
          <p className="mt-2 text-pretty">Chấm phát sáng trên bản đồ là quán được từ 3 người chấm 4 sao trở lên trong 30 ngày.</p>
        </details>
      </div>
      {state !== "ready" ? (
        <div role="status" className="space-y-2 border-t border-border px-4 py-4 text-center">
          <p>{state === "loading" ? "Đang tải bảng xếp hạng…" : "Không tải được bảng xếp hạng. Kiểm tra mạng rồi thử lại."}</p>
          {state === "error" && (
            <Button className="h-11 px-5" onClick={onRetry}>
              Thử lại
            </Button>
          )}
        </div>
      ) : rows.length ? (
        <Ranks rows={rows} selectedId={selectedId} onSelect={onSelect} />
      ) : (
        <div className="space-y-1 border-t border-border px-4 py-4">
          <p className="font-heading text-xl font-semibold">Bảng này chưa có quán nào</p>
          <p className="text-pretty text-muted-foreground">
            Chưa đủ dữ liệu cho {current.label} {where}, tính {span}. Bảng đếm dần khi mọi người mở xem, hỏi đường, lưu và đánh giá quán.
          </p>
        </div>
      )}
    </div>
  );
}
