import { lazy, Suspense } from "react";
import {
  Activity, Battery, BatteryLow, Bell, History, Link2, LoaderCircle, MapPin, Power, Radio,
  ShieldAlert, ShieldCheck, TriangleAlert, Wifi, WifiOff,
} from "lucide-react";
import { Empty, Pill } from "../../components/ui";
import { ageLabel, dateLabel } from "../../components/dashboard/format";

const GpsMap = lazy(() => import("../../components/dashboard/GpsMap"));
export const LazyGpsMap = GpsMap;

/* ---------- États des modules (uniquement à partir des données reçues) ---------- */

const NOT_REPORTED = {
  label: "État non transmis",
  tone: "neutral",
  detail: "Les lunettes ne transmettent pas encore l'état de ce module à la plateforme : aucune valeur n'est affichée.",
};

export function batteryStatus(device) {
  if (!device) return { label: "—", tone: "neutral", detail: "Aucune lunette associée." };
  if (device.battery_level == null) return { label: "Niveau non communiqué", tone: "neutral", detail: "Aucun niveau de batterie n'a encore été reçu." };
  if (device.battery_level <= 20) return { label: `${device.battery_level} % · faible`, tone: "warning", detail: "Dernier niveau reçu du téléphone du porteur. Recharge conseillée." };
  return { label: `${device.battery_level} %`, tone: "success", detail: "Dernier niveau transmis par le téléphone du porteur." };
}

export function gpsStatus(device, position, stale, apiError, now) {
  if (!device) return { label: "—", tone: "neutral", detail: "Aucune lunette associée." };
  if (apiError) return { label: "Non actualisé", tone: "warning", detail: "La synchronisation avec le serveur a échoué." };
  if (!position) return { label: "En attente du GPS", tone: "neutral", detail: "Aucune position transmise pour ces lunettes." };
  if (stale) return { label: "Position ancienne", tone: "warning", detail: "La dernière position date de plus de 5 minutes." };
  return { label: "GPS reçu", tone: "success", detail: `Dernière position reçue ${ageLabel(position.recorded_at, now).toLowerCase()}.` };
}

export function syncStatus(device, now) {
  if (!device) return { label: "—", tone: "neutral", detail: "Aucune lunette associée." };
  if (!device.last_seen) return { label: "Jamais synchronisées", tone: "neutral", detail: "Aucune transmission reçue depuis l'association." };
  const old = now - new Date(device.last_seen).getTime() > 120000;
  return { label: ageLabel(device.last_seen, now), tone: old ? "warning" : "success", detail: `Dernière transmission : ${dateLabel(device.last_seen)}.` };
}

const DETECTION_STALE_MS = 120000;

/** Caméra : dernière détection transmise par la Raspberry Pi (objets vus). */
export function detectionStatus(device, now) {
  if (!device) return { label: "—", tone: "neutral", detail: "Aucune lunette associée." };
  if (!device.last_detection_at) return { label: "En attente de détection", tone: "neutral", detail: "Aucune détection transmise par les lunettes pour le moment." };
  const objects = device.last_objects ?? [];
  const old = now - new Date(device.last_detection_at).getTime() > DETECTION_STALE_MS;
  const seen = objects.length ? objects.join(", ") : "Rien devant la caméra";
  return {
    label: old ? "Détection ancienne" : objects.length ? `${objects.length} objet${objects.length > 1 ? "s" : ""}` : "Voie dégagée",
    tone: old ? "warning" : "success",
    objects,
    detail: `${seen} · ${ageLabel(device.last_detection_at, now).toLowerCase()}.`,
  };
}

/** Capteur ultrason : dernière distance mesurée devant le porteur. */
export function distanceStatus(device, now) {
  if (!device) return { label: "—", tone: "neutral", detail: "Aucune lunette associée." };
  if (!device.last_detection_at) return { label: "En attente", tone: "neutral", detail: "Aucune mesure transmise par les lunettes pour le moment." };
  if (device.last_distance_cm == null) return { label: "Non mesurée", tone: "neutral", detail: "La dernière transmission ne contenait pas de distance." };
  const old = now - new Date(device.last_detection_at).getTime() > DETECTION_STALE_MS;
  return {
    label: `${Math.round(device.last_distance_cm)} cm`,
    tone: old ? "warning" : "success",
    detail: `Obstacle le plus proche mesuré par le capteur ultrason, ${ageLabel(device.last_detection_at, now).toLowerCase()}.`,
  };
}

function uptimeLabel(seconds) {
  if (seconds == null) return null;
  if (seconds < 60) return "moins d’une minute";
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} h`;
  return `${Math.floor(seconds / 86400)} j`;
}

function wifiLabel(rssi) {
  if (rssi == null) return null;
  const quality = rssi >= -60 ? "bon" : rssi >= -75 ? "moyen" : "faible";
  return `Wi-Fi ${quality} (${rssi} dBm)`;
}

/** Caméra ESP32-CAM : état vérifié par la Raspberry Pi à chaque transmission. */
export function esp32Status(device, now) {
  if (!device) return { label: "—", tone: "neutral", detail: "Aucune lunette associée." };
  if (!device.esp32_checked_at || !device.esp32_state) {
    return { label: "Non signalée", tone: "neutral", detail: "Les lunettes n’ont pas encore transmis l’état de leur caméra ESP32-CAM (la Raspberry Pi doit être lancée avec --esp32)." };
  }
  const state = device.esp32_state;
  const age = ageLabel(device.esp32_checked_at, now).toLowerCase();
  if (now - new Date(device.esp32_checked_at).getTime() > DETECTION_STALE_MS) {
    return { label: "État ancien", tone: "warning", detail: `Dernière vérification de la caméra ${age}.` };
  }
  if (!state.en_ligne) {
    return { label: "Injoignable", tone: "danger", detail: `La Raspberry Pi n’arrive plus à joindre la caméra ESP32-CAM (vérifié ${age}). Vérifiez son alimentation et son Wi-Fi.` };
  }
  const infos = [wifiLabel(state.rssi_dbm), state.ip ? `IP ${state.ip}` : null,
    state.uptime_s != null ? `allumée depuis ${uptimeLabel(state.uptime_s)}` : null].filter(Boolean);
  return { label: "En ligne", tone: state.rssi_dbm != null && state.rssi_dbm < -75 ? "warning" : "success", detail: `${infos.join(" · ")}. Vérifiée ${age}.` };
}

/** État de chaque composant 3D, pour les repères et l'inspecteur. */
export function partStatusFor(ctx) {
  return (id) => {
    if (!ctx.device) return { label: "Aucune lunette associée", tone: "neutral", detail: "Associez des lunettes pour suivre leurs modules." };
    if (id === "gps") return ctx.gps;
    // Caméra : un problème matériel de l'ESP32-CAM prime sur la dernière détection.
    if (id === "camera") return ["warning", "danger"].includes(ctx.esp32?.tone) ? ctx.esp32 : ctx.detection;
    if (id === "sensors") return ctx.distance;
    return NOT_REPORTED;
  };
}

/* ---------- Événements ---------- */

const EVENT_ICONS = {
  paired: Link2, connected: Wifi, offline: WifiOff, device_error: TriangleAlert, low_battery: BatteryLow,
  zone_exit: ShieldAlert, zone_updated: ShieldCheck, zone_removed: ShieldCheck, activated: Power, deactivated: Power,
};

function dayLabel(value) {
  const date = new Date(value);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return "Aujourd’hui";
  if (date.toDateString() === yesterday.toDateString()) return "Hier";
  return new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" }).format(date);
}

export function EventTimeline({ events, compact = false }) {
  const visible = compact ? events.slice(0, 5) : events;
  if (!visible.length) {
    return <Empty icon={Activity} title="L’activité s’affichera ici">Les événements des lunettes seront conservés au fil de leurs transmissions.</Empty>;
  }
  const groups = [];
  for (const event of visible) {
    const label = dayLabel(event.created_at);
    if (groups.at(-1)?.label !== label) groups.push({ label, items: [] });
    groups.at(-1).items.push(event);
  }
  return (
    <div className="cg-timeline">
      {groups.map((group) => (
        <div key={group.label} className="cg-timeline-group">
          {!compact && <h3 className="cg-timeline-day">{group.label}</h3>}
          <ol className="va-event-list">
            {group.items.map((event) => {
              const Icon = EVENT_ICONS[event.kind] ?? Radio;
              return (
                <li key={event.id} className={event.severity === "warning" ? "warning" : ""}>
                  <span className="cg-event-node"><Icon size={15} aria-hidden="true" /></span>
                  <div>
                    <p>{event.message}</p>
                    <time dateTime={event.created_at}>{dateLabel(event.created_at)}</time>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      ))}
    </div>
  );
}

/* ---------- Alertes en cours ---------- */

const ALERT_META = {
  battery: { label: "Batterie faible", icon: BatteryLow },
  gps: { label: "Suivi GPS", icon: MapPin },
  zone: { label: "Zone de sécurité", icon: ShieldAlert },
  connection: { label: "Connexion du dispositif", icon: WifiOff },
};

export function CurrentAlerts({ alerts }) {
  const order = { danger: 0, warning: 1, neutral: 2 };
  return (
    <ul className="va-current-alerts">
      {[...alerts].sort((a, b) => order[a.tone] - order[b.tone]).map((alert) => {
        const meta = ALERT_META[alert.id] ?? { label: "Alerte", icon: Bell };
        const Icon = meta.icon;
        return (
          <li key={alert.id} className={alert.tone}>
            <span><Icon size={18} aria-hidden="true" /></span>
            <div>
              <strong>{meta.label}</strong>
              <p>{alert.message}</p>
            </div>
            <em>{alert.tone === "danger" ? "Prioritaire" : alert.tone === "warning" ? "À vérifier" : "Information"}</em>
          </li>
        );
      })}
    </ul>
  );
}

/* ---------- Carte ---------- */

export function MapPanel({ ctx, history, setHistory, tall = false }) {
  const { device, positions, zone, position, stale, error } = ctx;
  return (
    <section className={`va-panel cg-map-panel ${tall ? "tall" : ""}`}>
      <div className="va-panel-head">
        <div>
          <h2><MapPin size={19} aria-hidden="true" /> Localisation de {device?.wearer_name || "votre proche"}</h2>
          <p>{position ? `Dernière réception : ${dateLabel(position.recorded_at)}` : "Sa dernière position, à portée de regard."}</p>
        </div>
        <span className="cg-map-pills"><LiveBadge status={ctx.live} /><Pill state={ctx.gps} /></span>
      </div>
      <Suspense fallback={<div className="va-map-loading"><LoaderCircle className="va-spin" /> Chargement de la carte…</div>}>
        <GpsMap key={device?.id ?? "unpaired"} device={device} positions={positions} zone={zone} showHistory={history} stale={stale || Boolean(error)} />
      </Suspense>
      <div className="va-map-footer">
        <span className="va-mono">
          <MapPin size={15} aria-hidden="true" />
          {position ? `${position.latitude.toFixed(6)}, ${position.longitude.toFixed(6)}` : "Aucune coordonnée disponible"}
          {position?.accuracy_m ? ` · ± ${Math.round(position.accuracy_m)} m` : ""}
        </span>
        <button className="va-text-button" disabled={!positions.length} aria-pressed={history} onClick={() => setHistory(!history)}>
          <History size={15} aria-hidden="true" />{history ? "Masquer le trajet" : "Afficher le trajet"}
        </button>
      </div>
    </section>
  );
}

export function BatteryIcon({ level }) {
  return level != null && level <= 20 ? <BatteryLow size={18} /> : <Battery size={18} />;
}

/** Indique si la carte reçoit les positions en temps réel (WebSocket) ou par actualisation. */
export function LiveBadge({ status }) {
  if (!status || status === "off") return null;
  const labels = { live: "En direct", connecting: "Connexion…", offline: "Actualisation 15 s" };
  return (
    <span className={`cg-live-badge ${status}`} role="status" title={status === "live" ? "Chaque nouvelle position s'affiche instantanément." : "Le temps réel est indisponible : la carte s'actualise toutes les 15 secondes."}>
      <i aria-hidden="true" />{labels[status]}
    </span>
  );
}
