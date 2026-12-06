import { useState } from "react";
import { useOutletContext } from "react-router-dom";
import { Bell, CheckCheck, ChevronDown, History, Info } from "lucide-react";
import { PageHeading } from "../../components/shell/AppShell";
import { Empty, Panel } from "../../components/ui";
import { CurrentAlerts, EventTimeline } from "./shared";

export default function Alerts() {
  const { device, alerts, attention, events } = useOutletContext();
  const [filter, setFilter] = useState("all");
  const warnings = events.filter((event) => event.severity === "warning");
  const shown = filter === "warning" ? warnings : events;

  return <>
    <PageHeading
      eyebrow="Toujours à vos côtés"
      title="Notifications & activité"
      description="Les points à vérifier d’abord, puis l’historique complet, du plus récent au plus ancien."
    />

    <div className="cg-alert-summary" role="status">
      <div className={attention.length ? "warning" : "calm"}>
        <strong>{attention.length}</strong><span>point{attention.length > 1 ? "s" : ""} à vérifier</span>
      </div>
      <div><strong>{alerts.length - attention.length}</strong><span>information{alerts.length - attention.length > 1 ? "s" : ""}</span></div>
      <div><strong>{warnings.length}</strong><span>alerte{warnings.length > 1 ? "s" : ""} dans le journal</span></div>
      <div><strong>{events.length}</strong><span>événement{events.length > 1 ? "s" : ""} au total</span></div>
    </div>

    <div className="va-notifications-layout">
      <Panel title="À vérifier maintenant" icon={Bell} subtitle="Calculé à partir des dernières données reçues.">
        {alerts.length ? <CurrentAlerts alerts={alerts} /> : (
          <Empty icon={CheckCheck} title={device ? "Aucun point à vérifier" : "Aucune lunette associée"}>
            {device ? "Aucun problème n’est signalé par les dernières données reçues." : "Associez des lunettes pour recevoir leur état et leurs alertes."}
          </Empty>
        )}
        <p className="va-note cg-gap-top"><Info size={16} aria-hidden="true" /> Les alertes de batterie et de sortie de zone sont enregistrées à la réception des transmissions. Les avertissements de données anciennes sont calculés à l’écran. Aucune notification SMS ou email n’est envoyée.</p>
      </Panel>

      <Panel
        title="Journal des événements"
        icon={History}
        subtitle="100 événements récents maximum."
        action={<>
          <label className="va-sr-only" htmlFor="va-event-filter">Filtrer les événements</label>
          <div className="va-select-wrap">
            <select id="va-event-filter" className="va-select" value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="all">Toute l’activité</option>
              <option value="warning">Alertes uniquement</option>
            </select>
            <ChevronDown size={15} aria-hidden="true" />
          </div>
        </>}
      >
        <EventTimeline events={shown} />
      </Panel>
    </div>
  </>;
}
