import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "MyPOS",
    short_name: "MyPOS",
    description: "Restaurant operations, in sync",
    start_url: "/en",
    scope: "/",
    display: "standalone",
    background_color: "#E4E4E4",
    theme_color: "#10141A",
    icons: [
      { src: "/brand/icons/app-icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/brand/icons/app-icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/brand/icons/app-icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
