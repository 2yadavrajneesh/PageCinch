import { useEffect, useState } from "react";
import { saveForOffline } from "@/lib/offline";

type InstallPrompt = Event & { prompt: () => Promise<unknown> };
declare global {
  interface Window { installPrompt?: InstallPrompt }
}

/** Shows an Install button where the browser allows it, and keeps the installed app usable offline. */
export function Install() {
  const [prompt, setPrompt] = useState<InstallPrompt>();

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {});
    const save = () => void saveForOffline().catch(() => {}); // tried again next time the app opens
    if (window.matchMedia("(display-mode: standalone)").matches) save();

    const offer = () => setPrompt(window.installPrompt);
    const installed = () => {
      setPrompt(undefined);
      save();
    };
    offer(); // the browser may have offered before this component appeared
    window.addEventListener("installoffer", offer);
    window.addEventListener("appinstalled", installed);
    return () => {
      window.removeEventListener("installoffer", offer);
      window.removeEventListener("appinstalled", installed);
    };
  }, []);

  if (!prompt) return null;
  return (
    <button className="btn install" onClick={() => {
      prompt.prompt().catch(() => {});
      // Each offer can be used once.
      window.installPrompt = undefined;
      setPrompt(undefined);
    }} aria-label="Install" title="Install">
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 3v12m0 0-5-5m5 5 5-5M5 21h14" />
      </svg>
      <span className="wide">Install</span>
    </button>
  );
}
