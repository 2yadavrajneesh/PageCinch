import type { Metadata, Viewport } from "next";
import "@fontsource-variable/archivo/wdth.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "PageCinch: compress large PDFs",
  description: "Compress large PDF files in your browser. Nothing is uploaded.",
};
export const viewport: Viewport = { themeColor: "#2b2d8f" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
