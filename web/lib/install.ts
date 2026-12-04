/** Cài app lên điện thoại. Android, máy tính: trình duyệt đưa sẵn hộp cài. iPhone: chỉ chỉ cách làm. */
import { useSyncExternalStore } from "react";

type Prompt = Event & { prompt: () => Promise<unknown> };

let waiting: Prompt | null = null;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());

if (typeof window !== "undefined") {
  // Sự kiện bắn rất sớm, phải nghe ngay khi mã được tải.
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    waiting = event as Prompt;
    changed();
  });
  window.addEventListener("appinstalled", () => {
    waiting = null;
    changed();
  });
}

export type InstallWay = "prompt" | "ios" | null;

function way(): InstallWay {
  const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  if (standalone) return null;
  if (waiting) return "prompt";
  return /iphone|ipad|ipod/i.test(navigator.userAgent) ? "ios" : null;
}

export function useInstall() {
  const how = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    way,
    () => null,
  );
  /** Hộp cài của trình duyệt chỉ mở được một lần cho mỗi lần mời. */
  const install = async () => {
    const prompt = waiting;
    waiting = null;
    changed();
    await prompt?.prompt();
  };
  return { how, install };
}

export function useOnline() {
  return useSyncExternalStore(
    (listener) => {
      window.addEventListener("online", listener);
      window.addEventListener("offline", listener);
      return () => {
        window.removeEventListener("online", listener);
        window.removeEventListener("offline", listener);
      };
    },
    () => navigator.onLine,
    () => true,
  );
}
