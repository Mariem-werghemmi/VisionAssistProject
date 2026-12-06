import { Suspense, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import {
  Activity, ArrowRight, BellRing, CheckCheck, Clock3, Eye, History, LoaderCircle, LocateFixed, Map as MapIcon,
  MapPin, Phone, Plus, Radar, RefreshCw, Route, Ruler, ShieldCheck, Wifi,
} from "lucide-react";
import { PageHeading } from "../../components/shell/AppShell";
import { Empty, Pill } from "../../components/ui";
import { dateLabel } from "../../components/dashboard/format";
import { CurrentAlerts, EventTimeline, LazyGpsMap, LiveBadge } from "./shared";

/** Batterie « liquide » : la hauteur suit le dernier niveau reçu, vide si inconnu. */
function LiquidBattery({ level, tone }) {
  const known = level != null;
  return (
    <div className={`cg-battery ${tone}`} role="meter" aria-label="Dernier niveau de batterie reçu" aria-valuemin={0} aria-valuemax={100} aria-valuenow={known ? level : undefined} aria-valuetext={known ? `${level} %` : "Niveau inconnu"}>
      <span className="cg-battery-cap" aria-hidden="true" />
      <span className="cg-battery-body" aria-hidden="true">
        <span className="cg-battery-fill" style={{ height: `${known ? Math.max(4, level) : 0}%` }}><i /></span>
      </span>
      <strong>{known ? `${level}%` : "—"}</strong>
    </div>
  );
}

/** Orbe de connexion : ondes continues seulement si les lunettes transmettent. */
function ConnectionOrb({ state }) {
  return (
    <div className={`cg-orb ${state.tone}`} aria-hidden="true">
      {state.tone === "success" && <><i /><i /></>}
      <span><Wifi size={20} /></span>
    </div>
  );
}

export default function Overview() {
  const ctx = useOutletContext();
  const { user, device, state, battery, gps, sync, detection, distance, alerts, attention, events, zone, now, refreshing, detailsReady, positions, position, hours, stale, error } = ctx;
  const [view, setView] = useState("map");
  const [history, setHistory] = useState(false);
  const firstName = user.full_name.split(" ")[0];
  const recentPoints = positions.filter((p) => now - new Date(p.recorded_at).getTime() <= hours * 3600000).length;

  return <>
    <PageHeading
      eyebrow="Votre espace de sérénité"
      title={<>Bonjour {firstName}</>}
      description={device ? `Où en est ${device.wearer_name} ? Tout ce que les lunettes ont transmis, en un regard.` : "Un regard sur l’essentiel, pour garder le lien avec votre proche."}
      actions={<>
        <span className="cg-today">{new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" }).format(now)}</span>
        <button className="va-button secondary" disabled={refreshing} onClick={ctx.refresh}><RefreshCw size={16} className={refreshing ? "va-spin" : ""} aria-hidden="true" /> Actualiser</button>
      </>}
    />

    <section className={`cg-live view-${view}`} aria-label="Suivi en direct">
      {/* Couche de fond : la carte ou la timeline */}
      <div className="cg-live-base">
        <AnimatePresence mode="wait" initial={false}>
          {view === "map" ? (
            <motion.div key="map" className="cg-live-map" initial={{ opacity: 0, scale: 1.02 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.98 }} transition={{ duration: 0.45 }}>
              <Suspense fallback={<div className="va-map-loading"><LoaderCircle className="va-spin" /> Chargement de la carte…</div>}>
                <LazyGpsMap key={device?.id ?? "unpaired"} device={device} positions={positions} zone={zone} showHistory={history} stale={stale || Boolean(error)} />
              </Suspense>
            </motion.div>
          ) : (
            <motion.div key="activity" className="cg-live-activity" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.45 }}>
              <div className="cg-live-activity-inner">
                <h2><Activity size={20} aria-hidden="true" /> Fil d’activité</h2>
                <EventTimeline events={events} />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Sélecteur de vue */}
      <div className="cg-view-switch" role="tablist" aria-label="Vue principale">
        <span className="cg-view-thumb" aria-hidden="true" />
        <button type="button" role="tab" aria-selected={view === "map"} className={view === "map" ? "active" : ""} onClick={() => setView("map")}><MapIcon size={15} aria-hidden="true" /> Carte</button>
        <button type="button" role="tab" aria-selected={view === "activity"} className={view === "activity" ? "active" : ""} onClick={() => setView("activity")}><Activity size={15} aria-hidden="true" /> Activité</button>
      </div>

      {/* Panneaux flottants */}
      <div className="cg-float-col">
        <motion.div className="cg-float cg-identity" initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.6 }}>
          <span className="va-overline">Personne accompagnée</span>
          <h2>{device ? device.wearer_name : "Votre présence fait toute la différence."}</h2>
          <div className={device ? "va-device-name" : "cg-device-placeholder"}>
            <span>{device ? device.name : "Aucune lunette associée"}</span>
            <Pill state={state} />
          </div>
          <p>{device ? state.description : "Associez ses lunettes pour suivre sa position, sa batterie et ses alertes."}</p>
          <div className="cg-identity-actions">
            <button className="va-button small" onClick={ctx.openPairing}><Plus size={15} aria-hidden="true" /> Associer des lunettes</button>
            {device && <Link className="va-button secondary small" to="/app/devices">Centre de contrôle <ArrowRight size={14} aria-hidden="true" /></Link>}
          </div>
        </motion.div>

        <motion.div className="cg-float cg-status" initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.6, delay: 0.12 }}>
          <span className="va-overline">Statut en direct</span>
          <div className="cg-status-main">
            <ConnectionOrb state={state} />
            <div>
              <strong>{state.label}</strong>
              <small>{sync.label}</small>
            </div>
            <LiquidBattery level={device?.battery_level} tone={battery.tone} />
          </div>
          <ul className="cg-status-list">
            <li className={gps.tone}><Radar size={15} aria-hidden="true" /><span>{position?.source === "phone" ? "GPS · téléphone" : "GPS"}</span><strong>{gps.label}</strong></li>
            <li className={battery.tone}><Activity size={15} aria-hidden="true" /><span>Batterie</span><strong>{battery.label}</strong></li>
            <li className={detection.tone} title={detection.detail}><Eye size={15} aria-hidden="true" /><span>Détection</span><strong>{detection.objects?.length ? detection.objects.slice(0, 3).join(", ") : detection.label}</strong></li>
            <li className={distance.tone}><Ruler size={15} aria-hidden="true" /><span>Distance</span><strong>{distance.label}</strong></li>
            <li className={sync.tone}><Clock3 size={15} aria-hidden="true" /><span>Synchro</span><strong>{device?.last_seen ? dateLabel(device.last_seen) : sync.label}</strong></li>
          </ul>
        </motion.div>
      </div>

      {view === "map" && (
        <div className="cg-map-bar">
          <LiveBadge status={ctx.live} />
          <span className="va-mono"><MapPin size={14} aria-hidden="true" />{position ? `${position.latitude.toFixed(5)}, ${position.longitude.toFixed(5)}` : "Aucune position reçue"}</span>
          <button className="va-text-button" disabled={!positions.length} aria-pressed={history} onClick={() => setHistory(!history)}>
            <History size={15} aria-hidden="true" />{history ? "Masquer le trajet" : "Afficher le trajet"}
          </button>
        </div>
      )}
    </section>

    <div className="cg-below">
      <section className="cg-alert-stream" aria-labelledby="cg-alerts-title">
        <div className="cg-section-title">
          <h2 id="cg-alerts-title"><BellRing size={19} aria-hidden="true" /> Points à vérifier</h2>
          <Pill state={{ tone: attention.length ? "warning" : device ? "success" : "neutral" }}>{attention.length ? `${attention.length} à vérifier` : device ? "Tout est calme" : "En attente"}</Pill>
        </div>
        {alerts.length ? <CurrentAlerts alerts={alerts} /> : (
          <Empty icon={CheckCheck} title={device ? "Aucun point à vérifier" : "Aucune lunette associée"}>
            {device ? "Aucun problème n’est signalé par les dernières données reçues." : "Les alertes apparaîtront après l’association."}
          </Empty>
        )}
      </section>

      <nav className="cg-dock" aria-label="Actions rapides">
        <Link to="/app/location" className="cg-dock-item"><span><LocateFixed size={19} aria-hidden="true" /></span><strong>Localiser</strong><small>{position ? "Dernière position" : "Aucune position"}</small></Link>
        <Link to="/app/location" className="cg-dock-item"><span><Route size={19} aria-hidden="true" /></span><strong>Trajets</strong><small>{recentPoints} point{recentPoints > 1 ? "s" : ""} · {hours} h</small></Link>
        <Link to="/app/alerts" className="cg-dock-item"><span><BellRing size={19} aria-hidden="true" /></span><strong>Notifications</strong><small>{events.length} événement{events.length > 1 ? "s" : ""}</small></Link>
        <button type="button" className="cg-dock-item zone" disabled={!device || !detailsReady} onClick={ctx.openZone}><span><ShieldCheck size={19} aria-hidden="true" /></span><strong>{zone ? "Ma zone" : "Zone de sécurité"}</strong><small>{zone ? `${zone.name} · ${zone.radius_m} m` : device ? "À configurer" : "Après association"}</small></button>
        <div className="cg-dock-item disabled" aria-disabled="true" title="Aucun moyen de contact n’est enregistré pour le porteur."><span><Phone size={19} aria-hidden="true" /></span><strong>Contacter</strong><small>Indisponible</small></div>
      </nav>
    </div>
  </>;
}
