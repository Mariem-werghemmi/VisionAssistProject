import { useContext } from "react";
import { ThemeContext } from "../context/ThemeContext";

/** Bascule clair / sombre : un astre qui passe du soleil à la lune. */
export default function ThemeToggle({ className = "" }) {
  const { theme, toggle } = useContext(ThemeContext);
  const dark = theme === "dark";
  return (
    <button
      type="button"
      className={`va-theme-toggle ${dark ? "is-dark" : ""} ${className}`}
      onClick={toggle}
      aria-label={dark ? "Passer au thème clair" : "Passer au thème sombre"}
      aria-pressed={dark}
      title={dark ? "Thème clair" : "Thème sombre"}
    >
      <span className="va-theme-track" aria-hidden="true">
        <span className="va-theme-stars"><i /><i /><i /></span>
        <span className="va-theme-thumb">
          <svg viewBox="0 0 24 24" width="18" height="18">
            <mask id="va-moon-mask">
              <rect width="24" height="24" fill="#fff" />
              <circle className="va-moon-cut" cx="24" cy="2" r="7" fill="#000" />
            </mask>
            <circle className="va-sun-core" cx="12" cy="12" r="5.2" mask="url(#va-moon-mask)" />
            <g className="va-sun-rays">
              {[0, 45, 90, 135, 180, 225, 270, 315].map((angle) => (
                <line key={angle} x1="12" y1="1.8" x2="12" y2="4" transform={`rotate(${angle} 12 12)`} />
              ))}
            </g>
          </svg>
        </span>
      </span>
    </button>
  );
}
