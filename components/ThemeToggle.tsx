"use client";

export function ThemeToggle() {
  const toggle = () => {
    const dark = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", dark);
    try {
      localStorage.setItem("pagecinch.theme", dark ? "dark" : "light");
    } catch {
      /* storage may be unavailable; the theme still applies for this visit */
    }
  };
  return (
    <button className="icon" onClick={toggle} aria-label="Switch light or dark theme" title="Switch theme">
      ◐
    </button>
  );
}
