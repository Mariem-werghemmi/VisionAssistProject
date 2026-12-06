import { useState } from "react";
import { Check, Copy, KeyRound, LoaderCircle, Smartphone, TriangleAlert, XCircle } from "lucide-react";
import client, { getErrorMessage } from "../../api/client";
import { issuePhoneToken, revokePhoneToken } from "../../api/devices";
import { dateLabel } from "./format";

function CopyField({ label, value }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="cg-secret">
      <span>{label}</span>
      <div>
        <code>{value}</code>
        <button
          type="button"
          className="va-icon-button"
          aria-label={copied ? `${label} copié` : `Copier : ${label}`}
          onClick={async () => {
            try { await navigator.clipboard.writeText(value); setCopied(true); window.setTimeout(() => setCopied(false), 1600); } catch { /* sélection manuelle possible */ }
          }}
        >
          {copied ? <Check size={15} /> : <Copy size={15} />}
        </button>
      </div>
    </div>
  );
}

/**
 * Configuration du téléphone du porteur : c'est lui qui envoie la position GPS.
 * Le jeton n'est affiché qu'une fois ; en générer un nouveau révoque l'ancien.
 */
export default function PhoneTokenPanel({ device, positions, onChanged }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [issued, setIssued] = useState(null);
  const endpoint = new URL("/positions", new URL(client.defaults.baseURL, window.location.href)).toString();
  const lastPhone = [...positions].reverse().find((p) => p.source === "phone");

  async function run(action) {
    setBusy(true);
    setError("");
    try {
      await action();
      onChanged();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const who = `${device.wearer_name || "porteur"} · ${device.name || "lunettes"} (${device.serial_number})`;
  // Le jeton est mémorisé avec sa lunette : il ne s'affiche que pour celle-ci.
  const generate = () => {
    const replace = device.phone_token_issued_at ? "\nL'ancien jeton de ces lunettes cessera de fonctionner." : "";
    if (!window.confirm(`Générer le jeton du téléphone de ${who} ?${replace}`)) return;
    run(async () => setIssued({ ...(await issuePhoneToken(device.id)), deviceId: device.id }));
  };
  const revoke = () => {
    if (!window.confirm("Révoquer le jeton ? Le téléphone du porteur ne pourra plus envoyer sa position.")) return;
    run(async () => { await revokePhoneToken(device.id); setIssued(null); });
  };

  return (
    <div className="cg-phone">
      <div className="cg-phone-state">
        <span className={`cg-phone-icon ${device.phone_token_issued_at ? "on" : ""}`}><Smartphone size={22} aria-hidden="true" /></span>
        <div>
          <strong>{device.phone_token_issued_at ? "Téléphone configurable" : "Aucun téléphone configuré"} · {device.wearer_name || "porteur"}</strong>
          <small>
            {device.phone_token_issued_at ? `Jeton émis le ${dateLabel(device.phone_token_issued_at)}` : "Générez un jeton pour que le téléphone du porteur envoie sa position."}
            {lastPhone ? ` · dernière position reçue ${dateLabel(lastPhone.recorded_at)}` : ""}
          </small>
        </div>
      </div>

      <p className="va-section-description">
        Le GPS des lunettes est remplacé par celui du téléphone que le porteur garde sur lui. Une fois configuré,
        le téléphone envoie sa position automatiquement : le porteur n'a rien à faire.
      </p>

      {issued && issued.deviceId === device.id && (
        <div className="cg-phone-secret" role="status">
          <p className="va-note"><Smartphone size={16} aria-hidden="true" /> Jeton pour <strong>{who}</strong> : à saisir uniquement dans le téléphone de {device.wearer_name || "ce porteur"}.</p>
          <CopyField label="Adresse d'envoi (POST)" value={endpoint} />
          <CopyField label="Jeton du téléphone (en-tête Authorization: Bearer …)" value={issued.token} />
          <p className="va-note"><TriangleAlert size={16} aria-hidden="true" /> Ce jeton ne sera plus affiché. Il permet uniquement d'envoyer des positions pour ces lunettes, et vous pouvez le révoquer à tout moment.</p>
        </div>
      )}
      {error && <p className="va-feedback error" role="alert">{error}</p>}

      <div className="va-form-actions">
        {device.phone_token_issued_at && (
          <button type="button" className="va-button danger" disabled={busy} onClick={revoke}><XCircle size={16} aria-hidden="true" /> Révoquer</button>
        )}
        <button type="button" className="va-button" disabled={busy} onClick={generate}>
          {busy ? <LoaderCircle size={16} className="va-spin" aria-hidden="true" /> : <KeyRound size={16} aria-hidden="true" />}
          {device.phone_token_issued_at ? "Générer un nouveau jeton" : "Générer le jeton du téléphone"}
        </button>
      </div>
    </div>
  );
}
