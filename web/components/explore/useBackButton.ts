import { useEffect, useRef, useState } from "react";

const MARK = "ngoNgonLayer";

/**
 * Nút quay lại của điện thoại đóng lớp đang mở trên cùng, không đẩy người dùng ra khỏi app.
 * Còn gì để đóng thì giữ đúng một mục đệm trong lịch sử trình duyệt; đóng hết bằng nút trong app
 * thì bỏ mục đó đi, để lần quay lại sau rời trang như thường.
 */
export function useBackButton(open: boolean, closeTop: () => void) {
  const held = useRef(false);
  const dropping = useRef(false);
  const close = useRef(closeTop);
  const [pops, setPops] = useState(0);

  useEffect(() => {
    close.current = closeTop;
  });

  useEffect(() => {
    const onPop = () => {
      const mine = held.current;
      held.current = false;
      if (dropping.current) dropping.current = false;
      else if (mine) close.current();
      setPops((n) => n + 1);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    if (dropping.current) return;
    if (open && !held.current) {
      window.history.pushState({ ...window.history.state, [MARK]: true }, "");
      held.current = true;
    } else if (!open && held.current) {
      dropping.current = true;
      window.history.back();
    }
  }, [open, pops]);
}

/** Đóng hộp thoại đang mở (so sánh, báo sai, điểm đi…) như bấm Esc. Trả false nếu không có hộp nào. */
export function closeDialog(): boolean {
  const dialog = document.querySelector<HTMLElement>('[role="dialog"][data-state="open"]');
  if (!dialog) return false;
  (dialog.contains(document.activeElement) ? document.activeElement! : dialog).dispatchEvent(
    // Radix đánh dấu phím đã dùng bằng preventDefault: phải huỷ được thì quán phía sau mới giữ nguyên.
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
  );
  return true;
}
