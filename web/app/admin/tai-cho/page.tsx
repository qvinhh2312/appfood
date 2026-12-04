import type { Metadata } from "next";
import { FieldScreen } from "@/components/admin/FieldScreen";

export const metadata: Metadata = {
  title: "Nhập tại chỗ · Ngõ Ngon",
  robots: { index: false, follow: false },
};

export default function Page() {
  return <FieldScreen />;
}
