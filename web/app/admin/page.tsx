import type { Metadata } from "next";
import { AdminScreen } from "@/components/admin/AdminScreen";

export const metadata: Metadata = {
  title: "Nhập liệu quán · Ngõ Ngon",
  robots: { index: false, follow: false },
};

export default function Page() {
  return <AdminScreen />;
}
