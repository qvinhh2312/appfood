/** Biểu tượng Ngõ Ngon: ghim bản đồ ôm một bát nóng trên nền mực. Giống app/icon.svg. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden className={className}>
      <rect width="64" height="64" rx="20" fill="#17171A"/>
      <path d="M32 9c-11 0-19.5 8.4-19.5 19.2C12.5 42 32 56 32 56s19.5-14 19.5-27.8C51.5 17.4 43 9 32 9Z" fill="#fff"/>
      <path d="M21 27h22c0 7-4.9 11.5-11 11.5S21 34 21 27Z" fill="#FF6FA8"/>
      <path d="M28 15.5c-2.4 2.6 2 4.2-.3 7M36.5 15.5c-2.4 2.6 2 4.2-.3 7" fill="none" stroke="#C62828" strokeWidth="2.6" strokeLinecap="round"/>
    </svg>
  );
}
