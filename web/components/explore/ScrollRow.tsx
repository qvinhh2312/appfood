"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

type Props = {
  label: string;
  className?: string;
  children: React.ReactNode;
  /** Điện thoại: mục ở giữa hàng nhô cao nhất, hai bên thấp dần như một vòm cung (px nhô lên). */
  arch?: number;
};

/** Đặt từng mục theo vòm cung: càng xa giữa hàng càng thấp và nhỏ. Dùng `translate` và `scale`
    riêng để không đè lên hiệu ứng rê chuột của biểu tượng bên trong. */
function bend(node: HTMLElement, lift: number) {
  const mid = node.getBoundingClientRect().left + node.clientWidth / 2;
  for (const child of Array.from(node.children) as HTMLElement[]) {
    const box = child.getBoundingClientRect();
    const t = Math.min(1, Math.abs(box.left + box.width / 2 - mid) / (node.clientWidth / 2));
    const arc = 1 - t * t;
    child.style.translate = `0 ${(-lift * arc).toFixed(1)}px`;
    child.style.scale = (0.9 + 0.1 * arc).toFixed(3);
  }
}

function flatten(node: HTMLElement) {
  for (const child of Array.from(node.children) as HTMLElement[]) {
    child.style.translate = "";
    child.style.scale = "";
  }
}

/** Hàng cuộn ngang cho danh sách còn dài thêm. Điện thoại vuốt; chuột thì nút lùi, tiến nhỏ hiện
    ra khi rê vào hàng hoặc đi tới bằng bàn phím. Máy không rê được thì nút luôn hiện. */
export function ScrollRow({ label, className = "", children, arch }: Props) {
  const track = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState({ start: true, end: true });

  const measure = useCallback(() => {
    const node = track.current;
    if (!node) return;
    const next = { start: node.scrollLeft <= 1, end: node.scrollLeft + node.clientWidth >= node.scrollWidth - 1 };
    setEdge((now) => (now.start === next.start && now.end === next.end ? now : next));
  }, []);

  const attach = useCallback(
    (node: HTMLDivElement | null) => {
      track.current = node;
      if (!node) return;
      const observer = new ResizeObserver(measure);
      observer.observe(node);
      return () => observer.disconnect();
    },
    [measure],
  );

  useEffect(() => {
    const node = track.current;
    if (!node || !arch) return;
    const phone = window.matchMedia("(max-width: 767px)");
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    const apply = () => {
      frame = 0;
      if (phone.matches && !calm.matches) bend(node, arch);
      else flatten(node);
    };
    const queue = () => {
      if (!frame) frame = requestAnimationFrame(apply);
    };
    apply();
    node.addEventListener("scroll", queue, { passive: true });
    const observer = new ResizeObserver(queue);
    observer.observe(node);
    phone.addEventListener("change", queue);
    calm.addEventListener("change", queue);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      node.removeEventListener("scroll", queue);
      observer.disconnect();
      phone.removeEventListener("change", queue);
      calm.removeEventListener("change", queue);
    };
  }, [arch]);

  const move = (way: 1 | -1) => track.current?.scrollBy({ left: way * track.current.clientWidth * 0.7, behavior: "smooth" });
  // Vùng bấm 44px, phần nhìn thấy chỉ 28px.
  const arrow =
    "absolute top-1/2 z-10 hidden size-11 -translate-y-1/2 items-center justify-center rounded-full opacity-0 transition-opacity duration-180 group-hover/row:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100 md:flex";
  const knob = "flex size-7 items-center justify-center rounded-full border border-border bg-card text-card-foreground shadow-md";

  return (
    <div className="group/row relative min-w-0">
      <div
        ref={attach}
        role="group"
        aria-label={label}
        onScroll={measure}
        // data-vaul-no-drag: vuốt ngang ở đây không kéo theo sheet.
        data-vaul-no-drag
        className={`no-scrollbar flex snap-x scroll-px-4 gap-2 overflow-x-auto overscroll-x-contain motion-reduce:scroll-auto ${className}`}
      >
        {children}
      </div>
      {!edge.start && (
        <button type="button" aria-label="Xem loại phía trước" onClick={() => move(-1)} className={`${arrow} -left-1`}>
          <span className={knob}>
            <ChevronLeft aria-hidden className="size-4" />
          </span>
        </button>
      )}
      {!edge.end && (
        <button type="button" aria-label="Xem thêm loại" onClick={() => move(1)} className={`${arrow} -right-1`}>
          <span className={knob}>
            <ChevronRight aria-hidden className="size-4" />
          </span>
        </button>
      )}
    </div>
  );
}
