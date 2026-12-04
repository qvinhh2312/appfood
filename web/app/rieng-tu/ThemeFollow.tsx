"use client";

import { useTheme } from "@/components/explore/useTheme";

/** Trang tĩnh vẫn theo giao diện sáng tối người dùng đã chọn. */
export function ThemeFollow() {
  useTheme();
  return null;
}
