import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Ngõ Ngon",
    short_name: "Ngõ Ngon",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#17171A",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
