import { useState } from "react";
import { useOutletContext } from "react-router-dom";
import { ArrowDownToLine, ChevronDown, Clock3, History, MapPin, Navigation, Route } from "lucide-react";
import { PageHeading } from "../../components/shell/AppShell";
import { Empty, Panel, Pill } from "../../components/ui";
import { ageLabel, dateLabel } from "../../components/dashboard/format";
import { MapPanel } from "./shared";

function distanceMeters(a, b) {
  const rad = (value) => value * Math.PI / 180;
  const h = Math.sin(rad(b.latitude - a.latitude) / 2) ** 2
    + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(rad(b.longitude - a.longitude) / 2) ** 2;
  return 6371000 * 2 * Math.asin(Math.sqrt(Math.min(1, h)));
}

function downloadPositions(positions, device) {
  const rows = ["date_utc,latitude,longitude,precision_metres", ...positions.map((p) => `${p.recorded_at},${p.latitude},${p.longitude},${p.accuracy_m ?? ""}`)];
  const url = URL.createObjectURL(new Blob([rows.join("\r\n")], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `visionassist-positions-${device.id}.csv`;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function Location() {
  const ctx = useOutletContext();
  const { device, positions, position, now, error, hours, setHours } = ctx;
  const [history, setHistory] = useState(false);
  const historyPositions = positions.filter((p) => now - new Date(p.recorded_at).getTime() <= hours * 3600000);
  const travelled = historyPositions.slice(1).reduce((sum, point, index) => sum + distanceMeters(historyPositions[index], point), 0);
  const span = historyPositions.length > 1
    ? new Date(historyPositions.at(-1).recorded_at) - new Date(historyPositions[0].recorded_at)
    : 0;

  return <>
    <PageHeading
      eyebrow="Le fil de ses déplacements"
      title="Localisation & trajets"
      description="Uniquement les positions réellement transmises par les lunettes · 500 points maximum par période."
      actions={<>
        <label className="va-sr-only" htmlFor="va-history-hours">Période</label>
        <div className="va-select-wrap">
          <select id="va-history-hours" className="va-select" value={hours} onChange={(e) => setHours(Number(e.target.value))}>
            <option value={24}>Dernières 24 heures</option>
            <option value={72}>3 derniers jours</option>
            <option value={168}>7 derniers jours</option>
          </select>
          <ChevronDown size={15} aria-hidden="true" />
        </div>
        <button className="va-button secondary" disabled={!historyPositions.length || Boolean(error)} onClick={() => downloadPositions(historyPositions, device)}>
          <ArrowDownToLine size={16} aria-hidden="true" /> Exporter CSV
        </button>
      </>}
    />

    <div className="cg-location">
      <MapPanel ctx={ctx} history={history} setHistory={setHistory} tall />
      <aside className="cg-location-side">
        <Panel title="Position actuelle" icon={Navigation} className="cg-position-card">
          {position ? <>
            <div className="cg-position-person">
              <span className="cg-position-avatar" aria-hidden="true"><MapPin size={22} /></span>
              <div>
                <strong>{device?.wearer_name}</strong>
                <Pill state={ctx.gps} />
              </div>
            </div>
            <dl className="cg-position-facts">
              <div><dt>Coordonnées</dt><dd className="va-mono">{position.latitude.toFixed(6)}<br />{position.longitude.toFixed(6)}</dd></div>
              <div><dt>Source</dt><dd>{position.source === "phone" ? "GPS du téléphone du porteur" : "Module GPS des lunettes"}</dd></div>
              <div><dt>Précision</dt><dd>{position.accuracy_m ? `± ${Math.round(position.accuracy_m)} m` : "Non communiquée"}</dd></div>
              <div><dt>Dernière mise à jour</dt><dd>{ageLabel(position.recorded_at, now)}<small>{dateLabel(position.recorded_at)}</small></dd></div>
              <div><dt>Adresse approximative</dt><dd className="cg-muted">Non disponible : la recherche d’adresse n’est pas encore intégrée.</dd></div>
            </dl>
          </> : (
            <Empty icon={MapPin} title={device ? "En attente d’une position" : "Aucune lunette associée"}>
              {device ? "La position apparaîtra dès la première transmission GPS des lunettes." : "Associez des lunettes pour suivre leur position."}
            </Empty>
          )}
        </Panel>
        <div className="cg-trip-stats">
          <div><Route size={18} aria-hidden="true" /><strong>{historyPositions.length > 1 ? `${(travelled / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} km` : "—"}</strong><small>Distance entre les points reçus</small></div>
          <div><History size={18} aria-hidden="true" /><strong>{historyPositions.length}</strong><small>Point{historyPositions.length > 1 ? "s" : ""} sur la période</small></div>
          <div><Clock3 size={18} aria-hidden="true" /><strong>{span ? `${Math.max(1, Math.round(span / 60000))} min` : "—"}</strong><small>Entre le premier et le dernier point</small></div>
        </div>
      </aside>
    </div>

    <Panel title="Historique des positions" icon={History} className="va-history-card" action={<span className="va-pill neutral"><i />{historyPositions.length} point{historyPositions.length > 1 ? "s" : ""}</span>}>
      {historyPositions.length ? (
        <div className="va-table-scroll cg-history-scroll">
          <table className="va-table">
            <thead><tr><th>Date de réception</th><th>Latitude</th><th>Longitude</th><th>Précision</th></tr></thead>
            <tbody>
              {[...historyPositions].reverse().map((p, index) => (
                <tr key={p.id} className={index === 0 ? "latest" : ""}>
                  <td><strong>{dateLabel(p.recorded_at)}</strong>{index === 0 && <span className="cg-latest-tag">Dernière</span>}</td>
                  <td className="va-mono">{p.latitude.toFixed(6)}</td>
                  <td className="va-mono">{p.longitude.toFixed(6)}</td>
                  <td>{p.accuracy_m ? `± ${Math.round(p.accuracy_m)} m` : "Non communiquée"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty icon={MapPin} title="Aucun trajet pour cette période">
          Les positions reçues des lunettes alimenteront cet historique. Une position plus ancienne reste visible sur la carte, si elle existe.
        </Empty>
      )}
    </Panel>
  </>;
}
