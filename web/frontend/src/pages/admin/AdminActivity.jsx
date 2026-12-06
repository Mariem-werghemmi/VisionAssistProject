import { useState } from "react";
import { Activity, BellRing, Info } from "lucide-react";
import { listAdminEvents } from "../../api/admin";
import { PageHeading } from "../../components/shell/AppShell";
import { Empty, Loader } from "../../components/ui";
import { dateLabel } from "../../components/dashboard/format";
import { AdminError, useAdminResource } from "./AdminLayout";

export default function AdminActivity() {
  const [severity, setSeverity] = useState("");
  const { data, error, loading, reload } = useAdminResource(
    (signal) => listAdminEvents({ limit: 200, ...(severity ? { severity } : {}) }, signal), [severity],
  );
  const events = data ?? [];

  return <>
    <PageHeading
      eyebrow="Supervision des connexions"
      title="Journal de la plateforme"
      description="Tous les événements des lunettes : associations, transmissions, déconnexions, batteries faibles, zones de sécurité."
    />
    <AdminError error={error} onRetry={reload} />
    <div className="ad-toolbar">
      <div className="ad-segments" role="group" aria-label="Filtrer par gravité">
        {[["", "Tout", Activity], ["warning", "Alertes", BellRing], ["info", "Informations", Info]].map(([value, label, Icon]) => (
          <button key={label} type="button" className={severity === value ? "active" : ""} aria-pressed={severity === value} onClick={() => setSeverity(value)}>
            <Icon size={14} aria-hidden="true" />{label}
          </button>
        ))}
      </div>
      <span className="ad-dim">{events.length} événement{events.length > 1 ? "s" : ""} (200 maximum)</span>
    </div>
    <section className="va-panel">
      {loading && !data ? <Loader title="Chargement du journal…" /> : events.length ? (
        <ol className="ad-log">
          {events.map((e) => (
            <li key={e.id} className={e.severity}>
              <time dateTime={e.created_at}>{dateLabel(e.created_at)}</time>
              <span className="ad-log-dot" aria-hidden="true" />
              <div>
                <p>{e.message}</p>
                <small><span className="va-mono">{e.serial_number}</span> · {e.wearer_name || "Porteur non renseigné"} · <span className="va-mono">{e.kind}</span></small>
              </div>
              <span className={`va-pill ${e.severity === "warning" ? "warning" : "info"}`}><i />{e.severity === "warning" ? "Alerte" : "Info"}</span>
            </li>
          ))}
        </ol>
      ) : <Empty icon={Activity} title="Aucun événement">Le journal se remplira avec les associations et les transmissions des lunettes.</Empty>}
    </section>
  </>;
}
