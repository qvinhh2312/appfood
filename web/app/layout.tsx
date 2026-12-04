import type { Metadata, Viewport } from "next";
import "maplibre-gl/dist/maplibre-gl.css";
import "./globals.css";
import { Providers } from "./providers";
import { Be_Vietnam_Pro } from "next/font/google";
import { cn } from "@/lib/utils";

const body = Be_Vietnam_Pro({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-body",
});

export const metadata: Metadata = {
  title: "Ngõ Ngon: quán ăn, cafe quanh bạn",
  description: "Tìm quán ăn, cafe, trạm xăng, hiệu thuốc đang mở quanh vị trí ghim ở Hà Nội.",
  appleWebApp: { capable: true, title: "Ngõ Ngon", statusBarStyle: "default" },
  icons: { icon: "/icon.svg", apple: "/icons/apple-180.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F5F3EE" },
    { media: "(prefers-color-scheme: dark)", color: "#101013" },
  ],
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" className={cn("font-sans", body.variable)}>
      <body className="bg-white text-neutral-900 antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
