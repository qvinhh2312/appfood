import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Ngõ Ngon",
    short_name: "Ngõ Ngon",
    description: "Tìm quán ăn, cafe và chỗ cần gấp quanh bạn ở Hà Nội.",
    lang: "vi",
    start_url: "/",
    display: "standalone",
    background_color: "#F5F3EE",
    theme_color: "#F5F3EE",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [{ name: "Chấm quán bạn đã đến", short_name: "Chấm quán", url: "/cham" }],
  };
}
