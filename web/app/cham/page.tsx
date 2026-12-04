import type { Metadata } from "next";
import { RateScreen } from "@/components/rate/RateScreen";

export const metadata: Metadata = {
  title: "Chấm quán bạn đã đến | Ngõ Ngon",
  description: "Gõ tên quán bạn đã đến, chấm sao, gửi. Mỗi quán chừng nửa phút.",
};

export default function Page() {
  return <RateScreen />;
}
