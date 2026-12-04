import { Star } from "lucide-react";

export const formatRating = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });

const FULL = "fill-sign stroke-sign-foreground dark:stroke-sign";

/** Điểm luôn đi kèm số lượt, để người xem tự cân độ tin cậy. */
export function Rating({ value, count }: { value: number; count: number }) {
  return (
    <span className="inline-flex items-center gap-1">
      <Star aria-hidden className={`size-4 ${FULL}`} />
      <span className="font-semibold">{formatRating(value)}</span>
      <span className="text-muted-foreground">({count} đánh giá)</span>
    </span>
  );
}

/** Một ngôi sao đầy, nửa hoặc rỗng. */
export function HalfStar({ fill, className }: { fill: number; className: string }) {
  return (
    <span aria-hidden className={`relative inline-block ${className}`}>
      <Star className="size-full stroke-muted-foreground" />
      {fill > 0 && (
        <span className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: fill >= 1 ? "100%" : "50%" }}>
          <Star className={`h-full ${FULL}`} style={{ width: fill >= 1 ? "100%" : "200%" }} />
        </span>
      )}
    </span>
  );
}

export function Stars({ value, size = "size-4" }: { value: number; size?: string }) {
  return (
    <span role="img" aria-label={`${formatRating(value)} trên 5 sao`} className="inline-flex gap-0.5">
      {[1, 2, 3, 4, 5].map((n) => (
        <HalfStar key={n} fill={value - n + 1} className={size} />
      ))}
    </span>
  );
}
