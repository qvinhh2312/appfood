import { Coffee, Fuel, Pill, Store, UtensilsCrossed, type LucideIcon } from "lucide-react";
import type { Kind } from "@/lib/explore";

/** Màu, biểu tượng và tên của từng loại. Hàng chip lọc dùng chính bảng này làm chú thích. */
export const KINDS: Record<Kind, { label: string; short: string; plate: string; icon: LucideIcon }> = {
  restaurant: { label: "Quán ăn", short: "Quán ăn", plate: "bg-food text-white", icon: UtensilsCrossed },
  cafe: { label: "Cafe", short: "Cafe", plate: "bg-sign text-sign-foreground", icon: Coffee },
  fuel: { label: "Trạm xăng", short: "Xăng", plate: "bg-fuel text-white", icon: Fuel },
  pharmacy: { label: "Hiệu thuốc", short: "Thuốc", plate: "bg-pharmacy text-white", icon: Pill },
  convenience: { label: "Tiện lợi", short: "Tiện lợi", plate: "bg-store text-white", icon: Store },
};
