import { Star } from "lucide-react";

export const formatRating = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });

/** Điểm luôn đi kèm số lượt, để người xem tự cân độ tin cậy. */
export function Rating({ value, count }: { value: number; count: number }) {
  return (
    <span className="inline-flex items-center gap-1">
      <Star aria-hidden className="size-4 fill-sign stroke-sign-foreground dark:stroke-sign" />
      <span className="font-semibold">{formatRating(value)}</span>
      <span className="text-muted-foreground">({count} đánh giá)</span>
    </span>
  );
}

export function Stars({ value }: { value: number }) {
  return (
    <span role="img" aria-label={`${value} trên 5 sao`} className="inline-flex gap-0.5">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} aria-hidden className={`size-4 ${n <= value ? "fill-sign stroke-sign-foreground dark:stroke-sign" : "stroke-muted-foreground"}`} />
      ))}
    </span>
  );
}
