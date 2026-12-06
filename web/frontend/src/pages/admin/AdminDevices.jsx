import { useState } from "react";
import { Check, Copy, KeyRound, LoaderCircle, Plus, Power, Search, Trash2, TriangleAlert } from "lucide-react";
import { deleteAdminDevice, listAdminDevices, registerDevice, setDeviceActive } from "../../api/admin";
import { getErrorMessage } from "../../api/client";
import { PageHeading } from "../../components/shell/AppShell";
import { Empty, Loader, Modal, Pill } from "../../components/ui";
import { ageLabel, dateLabel } from "../../components/dashboard/format";
import { AdminError, useAdminResource } from "./AdminLayout";

export function fleetState(device, now) {
  if (!device.is_active) return { label: "Désactivées", tone: "danger" };
  if (!device.owner) return { label: "En stock", tone: "info" };
  if (!device.last_seen) return { label: "En attente", tone: "neutral" };
  if (device.status === "error") return { label: "Erreur technique", tone: "danger" };
  if (device.status === "connected" && now - new Date(device.last_seen).getTime() <= 120000) return { label: "En ligne", tone: "success" };
  return { label: "Hors ligne", tone: "warning" };
}

function CopyButton({ value, label }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="va-icon-button ad-copy"
      aria-label={copied ? `${label} copié` : `Copier ${label}`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1600);
        } catch { /* presse-papiers indisponible : la valeur reste sélectionnable */ }
      }}
    >
      {copied ? <Check size={15} /> : <Copy size={15} />}
    </button>
  );
}

function RegisterForm({ onDone }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState(null);

  async function submit(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const payload = { serial_number: fields.get("serial_number").trim() };
    const key = fields.get("api_key");
    if (key) payload.api_key = key;
    setBusy(true);
    setError("");
    try {
      setCreated(await registerDevice(payload));
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (created) {
    return (
      <div className="ad-secret">
        <p className="va-feedback success" role="status"><Check size={17} aria-hidden="true" /> Lunettes <strong>{created.device.serial_number}</strong> enregistrées, sans connexion simulée.</p>
        <div className="ad-secret-row">
          <span>Code de jumelage à remettre au proche</span>
          <div><code>{created.pairing_code}</code><CopyButton value={created.pairing_code} label="le code de jumelage" /></div>
        </div>
        <div className="ad-secret-row">
          <span>Clé matérielle à configurer dans les lunettes</span>
          <div><code>{created.api_key}</code><CopyButton value={created.api_key} label="la clé matérielle" /></div>
        </div>
        <p className="va-note"><TriangleAlert size={16} aria-hidden="true" /> La clé matérielle ne sera plus jamais affichée : seule son empreinte est conservée. Notez-la maintenant.</p>
        <div className="va-form-actions"><button className="va-button" onClick={onDone}>J’ai noté ces informations</button></div>
      </div>
    );
  }

  return (
    <form className="va-form" onSubmit={submit}>
      <label>Numéro de série
        <input name="serial_number" required minLength={2} maxLength={50} autoComplete="off" placeholder="Ex. : VA-2026-0001" />
      </label>
      <label>Clé matérielle (facultatif)
        <input name="api_key" type="password" minLength={8} maxLength={72} autoComplete="new-password" />
        <span>Laissez vide pour générer une clé sûre. 8 à 72 caractères.</span>
      </label>
      {error && <p className="va-feedback error" role="alert">{error}</p>}
      <div className="va-form-actions">
        <button className="va-button" disabled={busy}>{busy ? <LoaderCircle size={16} className="va-spin" /> : <KeyRound size={16} />} Enregistrer les lunettes</button>
      </div>
    </form>
  );
}

const FILTERS = [
  ["all", "Toutes"],
  ["stock", "En stock"],
  ["claimed", "Associées"],
  ["inactive", "Désactivées"],
];

export default function AdminDevices() {
  const { data, error, loading, reload } = useAdminResource(listAdminDevices);
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [modal, setModal] = useState(false);
  const [pending, setPending] = useState(null);
  const [actionError, setActionError] = useState("");
  const now = Date.now();
  const devices = data ?? [];
  const counts = {
    all: devices.length,
    stock: devices.filter((d) => !d.owner).length,
    claimed: devices.filter((d) => d.owner).length,
    inactive: devices.filter((d) => !d.is_active).length,
  };
  const q = query.trim().toLowerCase();
  const shown = devices
    .filter((d) => filter === "all" || (filter === "stock" && !d.owner) || (filter === "claimed" && d.owner) || (filter === "inactive" && !d.is_active))
    .filter((d) => !q || [d.serial_number, d.name, d.wearer_name, d.owner?.full_name, d.owner?.email].some((v) => v?.toLowerCase().includes(q)));

  async function toggle(device) {
    const verb = device.is_active ? "désactiver" : "réactiver";
    if (!window.confirm(`Voulez-vous ${verb} les lunettes ${device.serial_number} ?${device.is_active ? " Elles ne pourront plus transmettre de données." : ""}`)) return;
    setPending(device.id);
    setActionError("");
    try {
      await setDeviceActive(device.id, !device.is_active);
      reload();
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setPending(null);
    }
  }

  async function remove(device) {
    // Suppression définitive : on fait retaper le numéro de série pour éviter un clic malheureux.
    const owner = device.owner ? ` Elles sont associées à ${device.owner.full_name}, qui ne les verra plus.` : "";
    const typed = window.prompt(
      `Supprimer définitivement les lunettes ${device.serial_number} ?${owner}\n`
      + "Leurs positions, alertes et zone de sécurité seront effacées, et leur clé ne fonctionnera plus. Cette action est irréversible.\n\n"
      + `Pour confirmer, tapez le numéro de série : ${device.serial_number}`,
    );
    if (typed === null) return;
    if (typed.trim() !== device.serial_number) {
      setActionError("Suppression annulée : le numéro de série saisi ne correspond pas.");
      return;
    }
    setPending(device.id);
    setActionError("");
    try {
      await deleteAdminDevice(device.id);
      reload();
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setPending(null);
    }
  }

  return <>
    <PageHeading
      eyebrow="Préparation & association"
      title="Flotte de lunettes"
      description="Enregistrez de nouvelles lunettes, suivez leur association aux proches et leur état de transmission."
      actions={<button className="va-button" onClick={() => setModal(true)}><Plus size={17} aria-hidden="true" /> Enregistrer des lunettes</button>}
    />
    <AdminError error={error} onRetry={reload} />
    {actionError && <p className="va-feedback error" role="alert">{actionError}</p>}

    <div className="ad-toolbar">
      <div className="ad-segments" role="group" aria-label="Filtrer la flotte">
        {FILTERS.map(([value, label]) => (
          <button key={value} type="button" className={filter === value ? "active" : ""} aria-pressed={filter === value} onClick={() => setFilter(value)}>
            {label}<span>{counts[value]}</span>
          </button>
        ))}
      </div>
      <label className="ad-search">
        <Search size={16} aria-hidden="true" />
        <span className="va-sr-only">Rechercher</span>
        <input className="va-input" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Série, porteur, proche…" />
      </label>
    </div>

    <section className="va-panel ad-table-panel">
      {loading && !data ? <Loader title="Chargement de la flotte…" /> : shown.length ? (
        <div className="va-table-scroll">
          <table className="va-table">
            <thead><tr><th>Lunettes</th><th>Porteur</th><th>Proche associé</th><th>État</th><th>Batterie</th><th>Dernière transmission</th><th>Code de jumelage</th><th><span className="va-sr-only">Actions</span></th></tr></thead>
            <tbody>
              {shown.map((d) => {
                const state = fleetState(d, now);
                return (
                  <tr key={d.id}>
                    <td><strong className="va-mono">{d.serial_number}</strong><small className="ad-sub">{d.name || "Non nommées"}</small></td>
                    <td>{d.wearer_name || <span className="ad-dim">—</span>}</td>
                    <td>{d.owner ? <><strong>{d.owner.full_name}</strong><small className="ad-sub">{d.owner.email}</small></> : <span className="ad-dim">Non associées</span>}</td>
                    <td><Pill state={state} /></td>
                    <td>{d.battery_level == null ? <span className="ad-dim">Non communiquée</span> : (
                      <span className={`ad-battery ${d.battery_level <= 20 ? "low" : ""}`}><i style={{ width: `${d.battery_level}%` }} />{d.battery_level} %</span>
                    )}</td>
                    <td title={d.last_seen ? dateLabel(d.last_seen) : undefined}>{d.last_seen ? ageLabel(d.last_seen, now) : <span className="ad-dim">Jamais</span>}</td>
                    <td>{d.pairing_code ? <span className="ad-code"><code>{d.pairing_code}</code><CopyButton value={d.pairing_code} label="le code de jumelage" /></span> : <span className="ad-dim">Utilisé</span>}</td>
                    <td>
                      <div className="ad-row-actions">
                        <button className="va-button small secondary" disabled={pending === d.id} onClick={() => toggle(d)}>
                          {pending === d.id ? <LoaderCircle size={14} className="va-spin" /> : <Power size={14} />} {d.is_active ? "Désactiver" : "Réactiver"}
                        </button>
                        <button className="va-button small danger" disabled={pending === d.id} onClick={() => remove(d)} aria-label={`Supprimer les lunettes ${d.serial_number}`}>
                          <Trash2 size={14} aria-hidden="true" /> Supprimer
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty title={devices.length ? "Aucun résultat" : "Aucune lunette enregistrée"}>
          {devices.length ? "Modifiez le filtre ou la recherche." : "Enregistrez les premières lunettes pour obtenir leur code de jumelage."}
        </Empty>
      )}
    </section>

    {modal && (
      <Modal eyebrow="Flotte" title="Enregistrer des lunettes" onClose={() => { setModal(false); reload(); }}>
        <RegisterForm onDone={() => { setModal(false); reload(); }} />
      </Modal>
    )}
  </>;
}
