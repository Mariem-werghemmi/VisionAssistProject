import { useEffect, useId, useRef } from "react";
import { motion } from "motion/react";
import { Glasses, X } from "lucide-react";

/* Composants de base du design system VisionAssist. */

export function Logo({ compact = false, tagline }) {
  return (
    <span className="va-logo">
      <span className="va-logo-mark" aria-hidden="true">
        <Glasses size={22} strokeWidth={1.8} />
        <span className="va-logo-scan" />
      </span>
      {!compact && (
        <span className="va-logo-text">
          <span className="va-logo-name">Vision<span>Assist</span></span>
          {tagline && <small>{tagline}</small>}
        </span>
      )}
    </span>
  );
}

export function Pill({ state, children }) {
  return (
    <span className={`va-pill ${state?.tone ?? "neutral"}`}>
      <i aria-hidden="true" />
      {children ?? state?.label}
    </span>
  );
}

export function Panel({ as: Tag = "section", className = "", title, icon: Icon, subtitle, action, children, ...props }) {
  return (
    <Tag className={`va-panel ${className}`} {...props}>
      {(title || action) && (
        <div className="va-panel-head">
          <div>
            {title && <h2>{Icon && <Icon size={19} aria-hidden="true" />}{title}</h2>}
            {subtitle && <p>{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </Tag>
  );
}

export function Empty({ icon: Icon = Glasses, title, children, action }) {
  return (
    <div className="va-empty">
      <span className="va-empty-icon"><Icon size={25} aria-hidden="true" /></span>
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function Modal({ title, eyebrow = "VisionAssist", onClose, children }) {
  const dialog = useRef(null);
  const titleId = useId();
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="va-modal"
      aria-labelledby={titleId}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === dialog.current) onClose(); }}
    >
      <div className="va-modal-head">
        <div>
          <span className="va-overline">{eyebrow}</span>
          <h2 id={titleId}>{title}</h2>
        </div>
        <button type="button" className="va-icon-button" onClick={onClose} aria-label="Fermer">
          <X size={20} />
        </button>
      </div>
      {children}
    </dialog>
  );
}

/** Jauge circulaire. `value` null = donnée indisponible (anneau vide, pas de valeur inventée). */
export function Ring({ value, size = 112, stroke = 8, color = "var(--cyan)", label, caption }) {
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const ratio = value == null ? 0 : Math.max(0, Math.min(100, value)) / 100;
  return (
    <div className="va-ring" style={{ width: size, height: size, color }}>
      <svg width={size} height={size} aria-hidden="true">
        <circle className="track" cx={size / 2} cy={size / 2} r={radius} fill="none" strokeWidth={stroke} />
        <circle
          className="value"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - ratio)}
        />
      </svg>
      <span className="va-ring-label">
        <strong style={{ color: "var(--text)" }}>{label}</strong>
        {caption && <small>{caption}</small>}
      </span>
    </div>
  );
}

/** Apparition progressive au défilement. */
export function Reveal({ as = "div", delay = 0, y = 24, children, ...props }) {
  const Component = motion[as] ?? motion.div;
  return (
    <Component
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.7, delay, ease: [0.22, 1, 0.36, 1] }}
      {...props}
    >
      {children}
    </Component>
  );
}

export function Loader({ title, children }) {
  return (
    <div className="va-initial-loading" role="status">
      <span className="va-loader" aria-hidden="true" />
      <h2>{title}</h2>
      {children && <p>{children}</p>}
    </div>
  );
}
