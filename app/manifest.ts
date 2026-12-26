import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "PageCinch: compress large PDFs",
    short_name: "PageCinch",
    description: "Compress large PDF files on your device. Nothing is uploaded.",
    id: "/",
    start_url: "/",
    display: "standalone",
    background_color: "#f6fafa",
    theme_color: "#f6fafa",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
