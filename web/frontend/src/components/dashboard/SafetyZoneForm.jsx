import { useState } from "react";
import { Crosshair, LoaderCircle, ShieldCheck, Trash2 } from "lucide-react";
import { saveSafetyZone, deleteSafetyZone } from "../../api/devices";
import { getErrorMessage } from "../../api/client";

export default function SafetyZoneForm({ device, zone, position, onSaved }) {
  const [center, setCenter] = useState({ latitude: zone?.latitude ?? "", longitude: zone?.longitude ?? "" });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function perform(action) {
    setBusy(true);
    setMessage("");
    setError("");
    try {
      await action();
      setMessage("Zone de sécurité mise à jour.");
      onSaved();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally { setBusy(false); }
  }

  function submit(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    perform(() => saveSafetyZone(device.id, {
      name: fields.get("name").trim(), latitude: Number(center.latitude),
      longitude: Number(center.longitude), radius_m: Number(fields.get("radius_m")),
    }));
  }

  return <form className="va-form" onSubmit={submit}>
    <label>Nom de la zone<input name="name" required minLength={2} maxLength={100} placeholder="Ex. : Autour de la maison" defaultValue={zone?.name ?? ""} /></label>
    <div className="va-field-row">
      <label>Latitude<input type="number" step="any" min={-90} max={90} required value={center.latitude} onChange={(e) => setCenter({ ...center, latitude: e.target.value })} /></label>
      <label>Longitude<input type="number" step="any" min={-180} max={180} required value={center.longitude} onChange={(e) => setCenter({ ...center, longitude: e.target.value })} /></label>
    </div>
    {position && <button type="button" className="va-text-button" onClick={() => setCenter({ latitude: position.latitude, longitude: position.longitude })}><Crosshair size={15} /> Utiliser la dernière position reçue</button>}
    <label>Rayon de la zone (en mètres)<input name="radius_m" type="number" min={100} max={50000} step={1} required defaultValue={zone?.radius_m ?? 500} /></label>
    <p className="va-note"><ShieldCheck size={17} /> Une alerte apparaît dans l’application lorsqu’une nouvelle position GPS est reçue en dehors de la zone. Le suivi dépend des transmissions des lunettes.</p>
    {error && <p role="alert" className="va-feedback error">{error}</p>}
    {message && <p role="status" className="va-feedback success">{message}</p>}
    <div className="va-form-actions">
      {zone && <button type="button" className="va-button secondary" disabled={busy} onClick={() => perform(() => deleteSafetyZone(device.id))}><Trash2 size={16} /> Supprimer</button>}
      <button className="va-button" disabled={busy}>{busy ? <LoaderCircle size={16} className="va-spin" /> : <ShieldCheck size={16} />} Enregistrer la zone</button>
    </div>
  </form>;
}
