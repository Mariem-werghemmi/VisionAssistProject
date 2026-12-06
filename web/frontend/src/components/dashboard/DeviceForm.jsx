import { useState } from "react";
import { Check, Link2, LoaderCircle, Save } from "lucide-react";
import { claimDevice, updateDevice } from "../../api/devices";
import { getErrorMessage } from "../../api/client";

export default function DeviceForm({ device, onSaved, onCancel }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  async function submit(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const payload = { name: fields.get("name").trim(), wearer_name: fields.get("wearer_name").trim() };
    if (!device) payload.pairing_code = fields.get("pairing_code").trim();
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      if (device) await updateDevice(device.id, payload);
      else await claimDevice(payload);
      setSaved(true);
      onSaved();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return <form className="va-form" onSubmit={submit}>
    {!device && <label>Code de jumelage
      <input name="pairing_code" required minLength={4} maxLength={20} autoComplete="off" placeholder="Code fourni avec vos lunettes" />
      <span>Le code doit correspondre à un dispositif enregistré par votre fournisseur.</span>
    </label>}
    <label>Nom de la personne accompagnée
      <input name="wearer_name" required minLength={2} maxLength={100} defaultValue={device?.wearer_name ?? ""} placeholder="Prénom et nom" autoComplete="off" />
    </label>
    <label>Nom des lunettes
      <input name="name" required minLength={2} maxLength={100} defaultValue={device?.name ?? ""} placeholder="Ex. : Lunettes de maman" />
    </label>
    {!device && <p className="va-note"><Link2 size={16} /> L’association relie les lunettes à votre compte. Leur connexion sera confirmée à la réception de leurs données.</p>}
    {error && <p className="va-feedback error" role="alert">{error}</p>}
    {saved && <p className="va-feedback success" role="status"><Check size={16} /> Modifications enregistrées.</p>}
    <div className="va-form-actions">
      {onCancel && <button type="button" className="va-button secondary" onClick={onCancel} disabled={busy}>Annuler</button>}
      <button className="va-button" disabled={busy}>
        {busy ? <LoaderCircle size={17} className="va-spin" /> : device ? <Save size={17} /> : <Link2 size={17} />}
        {busy ? "Enregistrement…" : device ? "Enregistrer le profil" : "Associer les lunettes"}
      </button>
    </div>
  </form>;
}
