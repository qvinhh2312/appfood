"use client";

import { useMutation } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { savePlace, type AdminPlace, type PlaceInput, type Status } from "@/lib/adminApi";
import { CATEGORIES, type Category } from "@/lib/api";
import { distanceBetween, type LatLng } from "@/lib/distance";
import { hoursValue, SOURCE_CHOICES, WEEKDAYS, type HoursDraft, type VerifySource } from "@/lib/field";
import { formatDistance } from "@/lib/geo";
import { useTags } from "@/lib/useTags";

const FIELD = "mt-1 h-12 w-full rounded-lg border border-input bg-card px-3 text-base";
const STATUSES: Record<Status, string> = { open: "Đang bán", closed_temp: "Tạm đóng", closed_perm: "Đóng hẳn" };
const HOURS: Record<HoursDraft["mode"], string> = { keep: "Giữ như cũ", daily: "Giờ mỗi ngày", always: "Cả ngày đêm", text: "Gõ tay", unknown: "Chưa rõ" };
const FAR_M = 150;

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={`min-h-11 rounded-full border px-4 text-base ${on ? "border-primary bg-primary font-semibold text-primary-foreground" : "border-input bg-card"}`}>
      {children}
    </button>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-2">
      <legend className="font-heading mb-2 text-lg font-semibold">{title}</legend>
      {children}
    </fieldset>
  );
}

type Props = {
  token: string;
  /** null là thêm quán mới tại chỗ đang đứng. */
  place: AdminPlace | null;
  at: LatLng | null;
  source: VerifySource | null;
  onSource: (source: VerifySource) => void;
  onBack: () => void;
  onSaved: (place: AdminPlace) => void;
};

export function FieldForm({ token, place, at, source, onSource, onBack, onSaved }: Props) {
  const catalog = useTags();
  const [name, setName] = useState("");
  const [category, setCategory] = useState<Category>(place?.category ?? "cafe");
  const [address, setAddress] = useState(place?.address ?? "");
  const [status, setStatus] = useState<Status>(place?.status ?? "open");
  const [hours, setHours] = useState<HoursDraft>(place ? { mode: "keep" } : { mode: "unknown" });
  const [tags, setTags] = useState<string[]>(place?.tags ?? []);
  const [touched, setTouched] = useState(false);
  // Giá là thứ đang thiếu nhiều nhất nên đứng đầu.
  const groups = [...(catalog.data?.[category] ?? [])].sort((a, b) => Number(b.label.startsWith("Ngân sách")) - Number(a.label.startsWith("Ngân sách")));
  const far = place && at ? Math.round(distanceBetween(at, place)) : null;
  const openHours = hoursValue(hours);
  const changed = !!name || address !== (place?.address ?? "") || status !== (place?.status ?? "open") || hours.mode !== (place ? "keep" : "unknown") || touched;

  const input = (): PlaceInput => {
    const allowed = new Set(groups.flatMap((g) => g.tags.map((t) => t.key)));
    const chosen = tags.filter((t) => allowed.has(t));
    const shared = { verify_source: source!, ...(openHours !== undefined && openHours !== null && { opening_hours: openHours }) };
    if (!place) return { ...shared, name: name.trim(), category, location: at!, tags: chosen, ...(address.trim() && { address: address.trim() }) };
    // Chỉ gửi trường đã đổi để không khoá nhầm trường khỏi lần đồng bộ bản đồ sau.
    return { ...shared, ...(address !== (place.address ?? "") && { address }), ...(status !== place.status && { status }), ...(touched && { tags: chosen }) };
  };
  const save = useMutation({ mutationFn: () => savePlace(token, place?.id ?? null, input()), onSuccess: onSaved });

  const missing = !source ? "Chọn cách bạn biết đã." : openHours === null ? "Giờ mở cửa nhập chưa xong." : !place && !name.trim() ? "Quán mới cần tên." : !place && !at ? "Quán mới cần vị trí." : !catalog.isSuccess ? "Đang tải danh sách đặc điểm…" : null;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!missing && !save.isPending) save.mutate();
      }}
      className="space-y-5 pt-3"
    >
      <header className="space-y-1">
        <button
          type="button"
          className="flex h-11 items-center gap-2 text-base font-semibold text-link"
          onClick={() => {
            if (!changed || confirm("Bỏ thay đổi chưa lưu?")) onBack();
          }}
        >
          <ArrowLeft aria-hidden className="size-5" /> Danh sách
        </button>
        <h1 className="font-heading text-2xl leading-snug font-bold break-words">{place?.name ?? "Quán mới ở đây"}</h1>
        {place && (
          <p className="text-sm text-muted-foreground">
            {CATEGORIES[place.category].label}
            {place.address && ` · ${place.address}`}
          </p>
        )}
        {far !== null && far > FAR_M && <p className="rounded-lg bg-muted px-3 py-2 text-sm font-medium">Bạn đang cách quán {formatDistance(far)}. Chọn đúng cách bạn biết nhé.</p>}
      </header>

      {!place && (
        <>
          <label className="block text-base font-semibold">
            Tên quán
            <input className={`${FIELD} font-normal`} value={name} maxLength={200} onChange={(e) => setName(e.target.value)} />
          </label>
          <Section title="Loại">
            <div className="flex flex-wrap gap-2">
              {(["cafe", "restaurant"] as const).map((key) => (
                <Chip key={key} on={category === key} onClick={() => setCategory(key)}>
                  {CATEGORIES[key].label}
                </Chip>
              ))}
            </div>
          </Section>
          <p className="text-sm text-muted-foreground">Ghim đặt đúng chỗ bạn đang đứng.</p>
        </>
      )}

      <Section title="Bạn biết bằng cách nào?">
        <div className="flex flex-wrap gap-2">
          {(Object.entries(SOURCE_CHOICES) as [VerifySource, string][]).map(([key, label]) => (
            <Chip key={key} on={source === key} onClick={() => onSource(key)}>
              {label}
            </Chip>
          ))}
        </div>
      </Section>

      {place && (
        <Section title="Quán còn bán không?">
          <div className="flex flex-wrap gap-2">
            {(Object.entries(STATUSES) as [Status, string][]).map(([key, label]) => (
              <Chip key={key} on={status === key} onClick={() => setStatus(key)}>
                {label}
              </Chip>
            ))}
          </div>
        </Section>
      )}

      <Section title="Giờ mở cửa">
        {place && <p className="text-sm text-muted-foreground">Đang ghi: {place.opening_hours ?? "chưa rõ"}</p>}
        <div className="flex flex-wrap gap-2">
          {(Object.keys(HOURS) as HoursDraft["mode"][])
            .filter((mode) => place || mode !== "keep")
            .map((mode) => (
              <Chip key={mode} on={hours.mode === mode} onClick={() => setHours(mode === "daily" ? { mode, open: "", close: "", off: "" } : mode === "text" ? { mode, raw: place?.opening_hours ?? "" } : { mode })}>
                {HOURS[mode]}
              </Chip>
            ))}
        </div>
        {hours.mode === "daily" && (
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm font-medium">
              Mở lúc
              <input type="time" className={FIELD} value={hours.open} onChange={(e) => setHours({ ...hours, open: e.target.value })} />
            </label>
            <label className="text-sm font-medium">
              Đóng lúc
              <input type="time" className={FIELD} value={hours.close} onChange={(e) => setHours({ ...hours, close: e.target.value })} />
            </label>
            <label className="col-span-2 text-sm font-medium">
              Ngày nghỉ trong tuần
              <select className={FIELD} value={hours.off} onChange={(e) => setHours({ ...hours, off: e.target.value })}>
                <option value="">Không nghỉ</option>
                {WEEKDAYS.map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
        {hours.mode === "text" && <input aria-label="Giờ mở cửa" className={FIELD} placeholder="Mo-Fr 07:00-22:00; Sa-Su 08:00-23:00" value={hours.raw} onChange={(e) => setHours({ mode: "text", raw: e.target.value })} />}
      </Section>

      {catalog.isError && (
        <p role="alert" className="text-sm text-destructive">
          Chưa tải được đặc điểm.{" "}
          <button type="button" className="h-11 underline" onClick={() => void catalog.refetch()}>
            Thử lại
          </button>
        </p>
      )}
      {groups.map((group) => (
        <Section key={group.label} title={group.label}>
          <div className="flex flex-wrap gap-2">
            {group.tags.map((tag) => (
              <Chip
                key={tag.key}
                on={tags.includes(tag.key)}
                onClick={() => {
                  setTouched(true);
                  setTags((now) => (now.includes(tag.key) ? now.filter((t) => t !== tag.key) : [...now, tag.key]));
                }}
              >
                {tag.label}
              </Chip>
            ))}
          </div>
        </Section>
      ))}

      <label className="block text-base font-semibold">
        Địa chỉ
        <input className={`${FIELD} font-normal`} value={address} maxLength={500} onChange={(e) => setAddress(e.target.value)} />
      </label>

      <div className="sticky bottom-0 -mx-4 space-y-1 border-t border-border bg-background px-4 py-3">
        {save.isError && (
          <p role="alert" className="text-sm text-destructive">
            {save.error instanceof TypeError ? "Mất mạng, chưa lưu được. Chữ đã chọn vẫn còn, bấm lại nhé." : save.error.message}
          </p>
        )}
        {missing && <p className="text-sm text-muted-foreground">{missing}</p>}
        <Button type="submit" className="h-12 w-full rounded-full text-base" disabled={!!missing || save.isPending}>
          {save.isPending ? "Đang lưu…" : "Lưu, đã kiểm hôm nay"}
        </Button>
      </div>
    </form>
  );
}
