/** Chữ cái đầu tên trong vòng tròn: app không lưu ảnh đại diện. */
export function Avatar({ name, className = "size-10 text-lg" }: { name: string; className?: string }) {
  return (
    <span aria-hidden className={`font-heading flex shrink-0 items-center justify-center rounded-full bg-pink leading-[1.35] font-bold text-pink-foreground uppercase ${className}`}>
      {[...name][0] ?? "?"}
    </span>
  );
}
