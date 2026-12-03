import { useCallback, useEffect, useState } from "react";

const KEY = "appfood.theme";

/** Sáng hoặc tối: theo hệ thống cho tới khi người dùng tự chọn. Chỉ áp cho màn đang dùng hook. */
export function useTheme() {
  const [dark, setDark] = useState<boolean | null>(null);

  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(KEY);
    } catch {}
    const system = window.matchMedia("(prefers-color-scheme: dark)");
    setDark(saved ? saved === "dark" : system.matches);
    if (saved) return;
    const follow = (e: MediaQueryListEvent) => setDark(e.matches);
    system.addEventListener("change", follow);
    return () => system.removeEventListener("change", follow);
  }, []);

  useEffect(() => {
    if (dark === null) return;
    document.documentElement.classList.toggle("dark", dark);
    return () => document.documentElement.classList.remove("dark");
  }, [dark]);

  const flip = useCallback(() => {
    setDark((d) => {
      try {
        localStorage.setItem(KEY, d ? "light" : "dark");
      } catch {}
      return !d;
    });
  }, []);

  return { dark, flip };
}
