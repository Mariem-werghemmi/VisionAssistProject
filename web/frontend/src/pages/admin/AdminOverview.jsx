import { Link } from "react-router-dom";
import { motion } from "motion/react";
import { Activity, ArrowRight, BatteryLow, BellRing, Glasses, MapPin, PackageOpen, Radio, RefreshCw, Users, WifiOff } from "lucide-react";
import { getOverview, listAdminDevices, listAdminEvents } from "../../api/admin";
import { PageHeading } from "../../components/shell/AppShell";
import { Empty, Loader, Panel } from "../../components/ui";
import { ActivityBars, Donut } from "../../components/charts";
import { ageLabel, dateLabel } from "../../components/dashboard/format";
import { AdminError, useAdminResource } from "./AdminLayout";

async function loadAll(signal) {
  const [overview, devices, warnings] = await Promise.all([
    getOverview(signal), listAdminDevices(signal), listAdminEvents({ severity: "warning", limit: 6 }, signal),
  ]);
  return { overview, devices, warnings };
}

function Kpi({ icon: Icon, label, value, hint, tone = "blue", delay = 0 }) {
  return (
    <motion.article
      className={`ad-kpi ${tone}`}
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
    >
      <span className="ad-kpi-icon"><Icon size={19} aria-hidden="true" /></span>
      <span className="ad-kpi-label">{label}</span>
      <strong>{value}</strong>
      <small>{hint}</small>
    </motion.article>
  );
}

export default function AdminOverview() {
  const { data, error, loading, reload } = useAdminResource(loadAll);
  if (loading && !data) return <Loader title="Chargement du centre d’opérations…">Lecture des données de la plateforme.</Loader>;
  const now = Date.now();
  const o = data?.overview;
  const devices = data?.devices ?? [];
  const watch = devices.filter((d) => !d.is_active || (d.battery_level != null && d.battery_level <= 20) || (d.owner && !d.last_seen));
  const onlineRatio = o && o.devices_claimed ? Math.round((o.devices_online / o.devices_claimed) * 100) : null;

  return <>
    <PageHeading
      eyebrow="Supervision en temps réel"
      title="Centre d’opérations"
      description="L’état général de la plateforme, calculé à partir des données réellement enregistrées."
      actions={<button className="va-button secondary" onClick={reload}><RefreshCw size={16} aria-hidden="true" /> Actualiser</button>}
    />
    <AdminError error={error} onRetry={reload} />

    {o && <>
      <section className="ad-pulse va-on-dark" aria-label="Santé de la plateforme">
        <div className="ad-pulse-core" aria-hidden="true"><span /><span /><span /><Radio size={26} /></div>
        <div className="ad-pulse-copy">
          <span className="va-overline">Santé de la plateforme</span>
          <h2>{o.devices_online} lunette{o.devices_online > 1 ? "s" : ""} en ligne <span>sur {o.devices_claimed} associée{o.devices_claimed > 1 ? "s" : ""}</span></h2>
          <p>{onlineRatio == null ? "Aucune lunette associée pour le moment." : `${onlineRatio} % des lunettes associées ont transmis dans les 2 dernières minutes.`}</p>
        </div>
        <div className="ad-pulse-meter" role="meter" aria-label="Lunettes associées en ligne" aria-valuemin={0} aria-valuemax={100} aria-valuenow={onlineRatio ?? 0}>
          <span style={{ width: `${onlineRatio ?? 0}%` }} />
        </div>
      </section>

      <div className="ad-kpis">
        <Kpi icon={Users} label="Comptes" value={o.users_total} hint={`${o.caregivers} proche${o.caregivers > 1 ? "s" : ""} · ${o.admins} admin${o.admins > 1 ? "s" : ""}`} delay={0} />
        <Kpi icon={Glasses} label="Lunettes" value={o.devices_total} hint={`${o.devices_in_stock} en stock · ${o.devices_claimed} associée${o.devices_claimed > 1 ? "s" : ""}`} tone="cyan" delay={0.05} />
        <Kpi icon={MapPin} label="Positions (24 h)" value={o.positions_24h} hint="Points GPS reçus" tone="violet" delay={0.1} />
        <Kpi icon={BellRing} label="Alertes (24 h)" value={o.warnings_24h} hint={`${o.events_24h} événement${o.events_24h > 1 ? "s" : ""} au total`} tone={o.warnings_24h ? "warning" : "green"} delay={0.15} />
        <Kpi icon={BatteryLow} label="Batterie faible" value={o.devices_low_battery} hint="Dernier niveau ≤ 20 %" tone={o.devices_low_battery ? "warning" : "green"} delay={0.2} />
        <Kpi icon={WifiOff} label="Jamais connectées" value={o.devices_never_seen} hint="Aucune transmission reçue" tone="neutral" delay={0.25} />
      </div>

      <div className="ad-grid">
        <Panel title="Activité des 7 derniers jours" icon={Activity} subtitle="Événements enregistrés par les lunettes et la plateforme." className="ad-span-2">
          <ActivityBars data={o.activity_7d} />
        </Panel>
        <Panel title="Répartition de la flotte" icon={Glasses}>
          <Donut
            total={o.devices_total}
            caption="lunettes"
            segments={[
              { label: "En ligne", value: o.devices_online, color: "#3ee0a1" },
              { label: "Associées, hors ligne", value: Math.max(0, o.devices_claimed - o.devices_online - devices.filter((d) => d.owner && !d.is_active).length), color: "#3d7bff" },
              { label: "En stock", value: devices.filter((d) => !d.owner && d.is_active).length, color: "#2fe3f0" },
              { label: "Désactivées", value: o.devices_inactive, color: "#ff8a7a" },
            ]}
          />
        </Panel>
      </div>

      <div className="ad-grid two">
        <Panel title="Lunettes à surveiller" icon={PackageOpen} action={<Link className="va-text-button" to="/admin/devices">Toute la flotte <ArrowRight size={15} aria-hidden="true" /></Link>}>
          {watch.length ? (
            <ul className="ad-watch">
              {watch.slice(0, 6).map((d) => (
                <li key={d.id}>
                  <span className="va-mono">{d.serial_number}</span>
                  <span>{d.wearer_name || "—"}</span>
                  <em className={!d.is_active ? "danger" : "warning"}>
                    {!d.is_active ? "Désactivées" : d.battery_level != null && d.battery_level <= 20 ? `Batterie ${d.battery_level} %` : "Jamais connectées"}
                  </em>
                </li>
              ))}
            </ul>
          ) : <Empty icon={Glasses} title="Rien à signaler">Aucune lunette désactivée, en batterie faible ou en attente de première connexion.</Empty>}
        </Panel>
        <Panel title="Dernières alertes" icon={BellRing} action={<Link className="va-text-button" to="/admin/activity">Journal complet <ArrowRight size={15} aria-hidden="true" /></Link>}>
          {data.warnings.length ? (
            <ol className="ad-alerts">
              {data.warnings.map((e) => (
                <li key={e.id}>
                  <span className="ad-alert-dot" aria-hidden="true" />
                  <div>
                    <p>{e.message}</p>
                    <small><span className="va-mono">{e.serial_number}</span> · {e.wearer_name || "Porteur non renseigné"} · <time dateTime={e.created_at} title={dateLabel(e.created_at)}>{ageLabel(e.created_at, now)}</time></small>
                  </div>
                </li>
              ))}
            </ol>
          ) : <Empty icon={BellRing} title="Aucune alerte enregistrée">Les batteries faibles, sorties de zone et déconnexions apparaîtront ici.</Empty>}
        </Panel>
      </div>
    </>}
  </>;
}
