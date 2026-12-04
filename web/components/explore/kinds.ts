import { Camera, Coffee, Cross, Fuel, Pill, Store, UtensilsCrossed, type LucideIcon } from "lucide-react";
import type { Kind } from "@/lib/explore";

/** Màu, biểu tượng và tên của từng loại. Hàng chip lọc dùng chính bảng này làm chú thích. */
export const KINDS: Record<Kind, { label: string; short: string; plate: string; edge: string; glow: string; icon: LucideIcon }> = {
  restaurant: { label: "Quán ăn", short: "Quán ăn", plate: "bg-food text-white", edge: "border-food", glow: "var(--food)", icon: UtensilsCrossed },
  cafe: { label: "Cafe", short: "Cafe", plate: "bg-sign text-sign-foreground", edge: "border-sign", glow: "var(--sign)", icon: Coffee },
  fuel: { label: "Trạm xăng", short: "Trạm xăng", plate: "bg-fuel text-white", edge: "border-fuel", glow: "var(--fuel)", icon: Fuel },
  pharmacy: { label: "Hiệu thuốc", short: "Hiệu thuốc", plate: "bg-pharmacy text-white", edge: "border-pharmacy", glow: "var(--pharmacy)", icon: Pill },
  convenience: { label: "Tiện lợi", short: "Tiện lợi", plate: "bg-store text-white", edge: "border-store", glow: "var(--store)", icon: Store },
  photobooth: { label: "Photobooth", short: "Photobooth", plate: "bg-booth text-white", edge: "border-booth", glow: "var(--booth)", icon: Camera },
  hospital: { label: "Bệnh viện", short: "Bệnh viện", plate: "bg-hospital text-white", edge: "border-hospital", glow: "var(--hospital)", icon: Cross },
};
