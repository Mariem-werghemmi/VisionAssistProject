import { createContext, useCallback, useMemo, useState } from "react";
import { flushSync } from "react-dom";

export const ThemeContext = createContext(null);
const STORAGE_KEY = "va_theme";

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#0b1d2c" : "#e8f0ed");
  try { localStorage.setItem(STORAGE_KEY, theme); } catch { /* stockage indisponible */ }
}

/** Thème global (clair / sombre), mémorisé et appliqué avant le rendu par index.html. */
export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme === "dark" ? "dark" : "light");

  const toggle = useCallback((event) => {
    const next = theme === "dark" ? "light" : "dark";
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const commit = () => flushSync(() => { setTheme(next); applyTheme(next); });

    // Révélation circulaire depuis le bouton (API View Transitions), sinon fondu des couleurs.
    if (!reduced && document.startViewTransition && event?.clientX !== undefined) {
      const x = event.clientX;
      const y = event.clientY;
      const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
      const transition = document.startViewTransition(commit);
      transition.ready.then(() => {
        document.documentElement.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
          { duration: 650, easing: "cubic-bezier(0.22, 1, 0.36, 1)", pseudoElement: "::view-transition-new(root)" },
        );
      }).catch(() => {});
      return;
    }
    if (!reduced) {
      document.documentElement.classList.add("va-theme-fading");
      window.setTimeout(() => document.documentElement.classList.remove("va-theme-fading"), 520);
    }
    commit();
  }, [theme]);

  const value = useMemo(() => ({ theme, toggle }), [theme, toggle]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
