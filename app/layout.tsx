import type { Metadata, Viewport } from "next";
import "@fontsource-variable/bricolage-grotesque/wdth.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "PageCinch: compress large PDFs",
  description: "Compress large PDF files in your browser. Nothing is uploaded.",
};
export const viewport: Viewport = {
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6fafa" },
    { media: "(prefers-color-scheme: dark)", color: "#121a1b" },
  ],
};

// Runs before first paint so the theme never flashes. Saved choice wins; otherwise follow the OS.
const themeScript = `try{var t=localStorage.getItem("pagecinch.theme");var d=t?t==="dark":window.matchMedia("(prefers-color-scheme: dark)").matches;document.documentElement.classList.toggle("dark",d)}catch(e){}`;

// The browser can offer installing before React is ready, so the offer is kept here.
const installScript = `addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.installPrompt=e;dispatchEvent(new Event("installoffer"))})`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <script dangerouslySetInnerHTML={{ __html: installScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
