import { lazy, Suspense, useRef } from "react";
import { GLASSES_PARTS } from "./parts";
import { hasWebGL, SceneBoundary, useInView, useReducedMotion } from "./support";

const GlassesStage = lazy(() => import("./GlassesStage"));

/** Illustration vectorielle utilisée sans WebGL (ou pendant le chargement de la 3D). */
export function GlassesFallback({ selected, onSelect, hotspots = true, tone = "brand" }) {
  return (
    <div className={`va-glasses-fallback tone-${tone}`}>
      <svg viewBox="0 0 400 220" role="img" aria-label="Illustration des lunettes VisionAssist">
        <defs>
          <linearGradient id="va-fb-frame" x1="0" x2="1">
            <stop offset="0" stopColor="#2a3d7a" />
            <stop offset="0.5" stopColor="#1a254d" />
            <stop offset="1" stopColor="#2a3d7a" />
          </linearGradient>
          <linearGradient id="va-fb-lens" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#78c2ff" stopOpacity="0.35" />
            <stop offset="1" stopColor="#2fe3f0" stopOpacity="0.08" />
          </linearGradient>
        </defs>
        <ellipse cx="200" cy="196" rx="150" ry="12" className="va-fb-halo" />
        <path d="M30 72 L14 150" stroke="url(#va-fb-frame)" strokeWidth="9" strokeLinecap="round" fill="none" />
        <path d="M370 72 L386 150" stroke="url(#va-fb-frame)" strokeWidth="9" strokeLinecap="round" fill="none" />
        <rect x="30" y="58" width="340" height="24" rx="11" fill="url(#va-fb-frame)" />
        <rect x="40" y="66" width="150" height="104" rx="38" fill="url(#va-fb-lens)" stroke="url(#va-fb-frame)" strokeWidth="11" />
        <rect x="210" y="66" width="150" height="104" rx="38" fill="url(#va-fb-lens)" stroke="url(#va-fb-frame)" strokeWidth="11" />
        <path d="M188 92 Q200 80 212 92" stroke="url(#va-fb-frame)" strokeWidth="8" fill="none" />
        <line x1="70" y1="78" x2="330" y2="78" stroke="#3d7bff" strokeWidth="1.5" opacity="0.9" />
        <circle cx="200" cy="70" r="8" fill="#0a1020" stroke="#2fe3f0" strokeWidth="2" />
        <circle cx="200" cy="70" r="3.5" fill="#2fe3f0" />
        <circle cx="330" cy="70" r="4" fill="#9d84ff" />
        <circle cx="70" cy="70" r="4" fill="#9d84ff" />
        <circle cx="140" cy="70" r="2.6" className="va-fb-led" />
        <rect className="va-fb-scan" x="40" y="66" width="320" height="3" rx="1.5" />
      </svg>
      {hotspots && GLASSES_PARTS.map((part) => {
        const Icon = part.icon;
        const active = selected === part.id;
        return (
          <button
            key={part.id}
            type="button"
            className={`va-hotspot ${active ? "active" : ""}`}
            style={{ "--c": part.color, left: `${part.svg[0]}%`, top: `${part.svg[1]}%` }}
            aria-pressed={active}
            aria-label={`${part.title} : ${part.summary}`}
            onClick={() => onSelect?.(active ? null : part.id)}
          >
            <span className="va-hotspot-dot"><Icon size={13} aria-hidden="true" /></span>
            <span className="va-hotspot-label">{part.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * Lunettes VisionAssist interactives. Choisit la 3D (WebGL) ou l'illustration de repli,
 * suspend le rendu hors écran et respecte « réduire les animations ».
 */
export default function GlassesViewer({ className = "", label = "Lunettes VisionAssist en 3D", ...props }) {
  const wrapper = useRef(null);
  const visible = useInView(wrapper);
  const reducedMotion = useReducedMotion();
  const fallback = <GlassesFallback {...props} />;
  return (
    <div ref={wrapper} className={`va-stage ${className}`} role="group" aria-label={label}>
      {hasWebGL() ? (
        <SceneBoundary fallback={fallback}>
          <Suspense fallback={<div className="va-stage-loading" aria-hidden="true"><span className="va-loader" /></div>}>
            <GlassesStage {...props} visible={visible} reducedMotion={reducedMotion} />
          </Suspense>
        </SceneBoundary>
      ) : fallback}
    </div>
  );
}
