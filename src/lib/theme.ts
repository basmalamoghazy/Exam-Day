import { useSyncExternalStore } from "react";

// index.html sets the first theme before the page is drawn, so it never flashes.
// Until the button is pressed, the app follows the device.
const KEY = "examday-theme";
const root = document.documentElement;
const listeners = new Set<() => void>();

const isDark = () => root.dataset.theme === "dark";
function show(dark: boolean) {
  // Everything changes at once. Fading boxes under text that has already changed looks broken.
  root.classList.add("switching");
  root.dataset.theme = dark ? "dark" : "light";
  void getComputedStyle(root).color;
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove("switching")));
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#121213" : "#FFFFFF");
  for (const f of listeners) f();
}
const chosen = () => { try { return localStorage.getItem(KEY); } catch { return null; } };

matchMedia("(prefers-color-scheme: dark)").addEventListener("change", (e) => { if (!chosen()) show(e.matches); });
addEventListener("storage", (e) => { if (e.key === KEY && e.newValue) show(e.newValue === "dark"); });

export function useDark(): [boolean, () => void] {
  const dark = useSyncExternalStore((f) => { listeners.add(f); return () => { listeners.delete(f); }; }, isDark);
  return [dark, () => {
    show(!dark);
    try { localStorage.setItem(KEY, dark ? "light" : "dark"); } catch { /* Private browsing: it lasts until the page closes. */ }
  }];
}
