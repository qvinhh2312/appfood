import type { Metadata, Viewport } from "next";
import "maplibre-gl/dist/maplibre-gl.css";
import "./globals.css";
import { Providers } from "./providers";
import { Barlow_Condensed, Be_Vietnam_Pro } from "next/font/google";
import { cn } from "@/lib/utils";

const body = Be_Vietnam_Pro({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-body",
});
const sign = Barlow_Condensed({
  subsets: ["latin", "vietnamese"],
  weight: ["600", "700"],
  variable: "--font-sign",
});

export const metadata: Metadata = {
  title: "appfood: quán ăn, cafe quanh bạn",
  description: "Tìm quán ăn, cafe, trạm xăng, hiệu thuốc đang mở quanh vị trí ghim ở Hà Nội.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#12469B",
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" className={cn("font-sans", body.variable, sign.variable)}>
      <body className="bg-white text-neutral-900 antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
