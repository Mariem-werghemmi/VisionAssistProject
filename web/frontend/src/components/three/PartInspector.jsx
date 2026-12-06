import { AnimatePresence, motion } from "motion/react";
import { GLASSES_PARTS } from "./parts";

/**
 * Liste accessible des composants des lunettes, synchronisée avec les repères 3D.
 * `statusFor(id)` (optionnel) renvoie l'état réel d'un module : { label, tone, detail }.
 */
export default function PartInspector({ selected, onSelect, statusFor }) {
  const part = GLASSES_PARTS.find((item) => item.id === selected);
  const status = part && statusFor?.(part.id);
  return (
    <div className="va-inspector">
      <div className="va-inspector-list" role="group" aria-label="Composants des lunettes">
        {GLASSES_PARTS.map((item) => {
          const Icon = item.icon;
          const itemStatus = statusFor?.(item.id);
          return (
            <button
              key={item.id}
              type="button"
              className={`va-inspector-chip ${selected === item.id ? "active" : ""}`}
              style={{ "--c": item.color }}
              aria-pressed={selected === item.id}
              onClick={() => onSelect(selected === item.id ? null : item.id)}
            >
              <Icon size={16} aria-hidden="true" />
              <span>{item.label}</span>
              {itemStatus && <i className={`va-chip-dot ${itemStatus.tone}`} aria-label={itemStatus.label} />}
            </button>
          );
        })}
      </div>
      <div className="va-inspector-detail" aria-live="polite">
        <AnimatePresence mode="wait">
          {part ? (
            <motion.div
              key={part.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
              style={{ "--c": part.color }}
            >
              <span className="va-inspector-icon"><part.icon size={22} aria-hidden="true" /></span>
              <h3>{part.title}</h3>
              <p className="va-inspector-summary">{part.summary}</p>
              <p>{part.details}</p>
              {status && (
                <p className={`va-inspector-status ${status.tone}`}>
                  <strong>{status.label}</strong>
                  {status.detail}
                </p>
              )}
            </motion.div>
          ) : (
            <motion.p key="hint" className="va-inspector-hint" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              Faites pivoter les lunettes, zoomez, puis touchez un repère lumineux ou un composant pour découvrir son rôle.
            </motion.p>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
