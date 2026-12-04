"use client";

import { useQuery } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getOptions, type Gender, type Options, type Prefs } from "@/lib/account";

export const useOptions = () => useQuery({ queryKey: ["account-options"], queryFn: getOptions, staleTime: Infinity });

export const FIELD = "h-11 w-full rounded-xl border border-input bg-card px-3 text-base font-normal";
export const LABEL = "block space-y-1 text-sm font-semibold";

type ChipsProps<T extends string> = { legend: string; choices: [T, string][]; picked: T[]; onToggle: (value: T) => void };

export function Chips<T extends string>({ legend, choices, picked, onToggle }: ChipsProps<T>) {
  return (
    <fieldset className="space-y-1.5">
      <legend className="mb-1.5 text-sm font-semibold">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {choices.map(([value, label]) => {
          const on = picked.includes(value);
          return (
            <Button
              key={value}
              type="button"
              variant={on ? "default" : "outline"}
              aria-pressed={on}
              className="h-auto min-h-11 gap-1.5 rounded-full px-4 py-2 text-sm whitespace-normal"
              onClick={() => onToggle(value)}
            >
              {on && <Check aria-hidden className="size-4" />}
              {label}
            </Button>
          );
        })}
      </div>
    </fieldset>
  );
}

const capital = <T extends string>(table: Record<T, string>) =>
  (Object.entries(table) as [T, string][]).map(([k, v]): [T, string] => [k, v[0].toUpperCase() + v.slice(1)]);

type FieldProps<T> = { value: T; options: Options; onChange: (next: T) => void };

export function GenderField<T extends { gender: Gender | null }>({ value, options, onChange }: FieldProps<T>) {
  return (
    <Chips
      legend="Giới tính (bỏ trống là không muốn nói)"
      choices={capital(options.genders)}
      picked={value.gender ? [value.gender] : []}
      onToggle={(gender) => onChange({ ...value, gender: value.gender === gender ? null : gender })}
    />
  );
}

export type Taste = { likes: string[]; note: string | null; prefs: Prefs };

const flip = (list: string[], value: string) => (list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);

/** Công tắc cá nhân hoá. Chưa chạm là đang bật. */
export function PersonalField<T extends Taste>({ value, onChange }: { value: T; onChange: (next: T) => void }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-2xl bg-muted p-3 text-sm">
      <input
        type="checkbox"
        checked={value.prefs.personal !== false}
        onChange={(e) => onChange({ ...value, prefs: { ...value.prefs, personal: e.target.checked } })}
        className="mt-0.5 size-5 shrink-0 accent-primary"
      />
      <span className="text-pretty">
        <span className="block font-semibold">Gợi ý theo gu của mình</span>
        Tắt thì kết quả không xếp theo gu của bạn và trợ lý không nhận điều bạn khai. Quán đã lưu vẫn còn.
      </span>
    </label>
  );
}

/** Sở thích và nhu cầu riêng, mọi mục đều bỏ trống được. */
export function TasteFields<T extends Taste>({ value, options, onChange }: FieldProps<T>) {
  const { prefs } = value;
  const set = (next: Partial<Prefs>) => onChange({ ...value, prefs: { ...prefs, ...next } });
  const text = (label: string, placeholder: string, current: string | null, max: number, write: (v: string | null) => void) => (
    <label className={LABEL}>
      {label}
      <input value={current ?? ""} onChange={(e) => write(e.target.value || null)} maxLength={max} placeholder={placeholder} className={FIELD} />
    </label>
  );
  return (
    <>
      <Chips legend="Bạn thích chỗ thế nào" choices={Object.entries(options.likes)} picked={value.likes} onToggle={(like) => onChange({ ...value, likes: flip(value.likes, like) })} />
      <Chips legend="Mức chi một người một bữa" choices={capital(options.budgets)} picked={prefs.budget ? [prefs.budget] : []} onToggle={(b) => set({ budget: prefs.budget === b ? null : b })} />
      <Chips legend="Hay đi cùng ai" choices={capital(options.company)} picked={prefs.company} onToggle={(c) => set({ company: flip(prefs.company, c) })} />
      <Chips legend="Thường đi bằng gì" choices={capital(options.vehicles)} picked={prefs.vehicle ? [prefs.vehicle] : []} onToggle={(v) => set({ vehicle: prefs.vehicle === v ? null : v })} />
      {text("Món khoái khẩu", "Ví dụ: phở bò, bún chả, trà đào", prefs.dishes, 120, (dishes) => set({ dishes }))}
      {text("Không ăn được hoặc muốn tránh", "Ví dụ: hải sản, đồ quá cay", prefs.avoid, 120, (avoid) => set({ avoid }))}
      {text("Kể thêm", "Ví dụ: ghét chỗ phải xếp hàng", value.note, 200, (note) => onChange({ ...value, note }))}
    </>
  );
}
