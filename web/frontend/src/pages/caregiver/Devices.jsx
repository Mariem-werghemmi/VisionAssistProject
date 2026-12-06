import { useState } from "react";
import { useOutletContext } from "react-router-dom";
import { Bluetooth, Camera, Clock3, Cpu, Link2, MapPin, Radar, Radio, Settings2, ShieldCheck, Smartphone, UserRound, Wifi } from "lucide-react";
import { PageHeading } from "../../components/shell/AppShell";
import { Panel, Pill, Ring } from "../../components/ui";
import GlassesViewer from "../../components/three/GlassesViewer";
import PartInspector from "../../components/three/PartInspector";
import DeviceForm from "../../components/dashboard/DeviceForm";
import SafetyZoneForm from "../../components/dashboard/SafetyZoneForm";
import PhoneTokenPanel from "../../components/dashboard/PhoneTokenPanel";
import { dateLabel } from "../../components/dashboard/format";
import { BatteryIcon, partStatusFor } from "./shared";

const TONE_COLOR = { success: "var(--success)", warning: "var(--warning)", danger: "var(--danger)", neutral: "var(--neutral)" };
const UNREPORTED = { label: "État non transmis", tone: "neutral" };

function ModuleTile({ icon, label, status, children }) {
  return (
    <article className={`cg-module ${status.tone}`}>
      <div className="cg-module-head">
        <span className="cg-module-icon" aria-hidden="true">{icon}</span>
        <Pill state={status} />
      </div>
      <h3>{label}</h3>
      {children}
    </article>
  );
}

export default function Devices() {
  const ctx = useOutletContext();
  const { device, state, battery, gps, sync, detection, distance, esp32, zone, position, detailsReady } = ctx;
  const [part, setPart] = useState(null);
  const statusFor = partStatusFor(ctx);

  return <>
    <PageHeading
      eyebrow="Centre de contrôle"
      title="Mes lunettes"
      description="L’état de chaque module, tel que transmis par les lunettes. Ce qui n’est pas transmis est indiqué comme tel."
    />

    <section className="cg-control">
      <div className="cg-control-stage">
        <GlassesViewer tone={device ? state.tone : "brand"} selected={part} onSelect={setPart} label="Lunettes en 3D : touchez un composant pour voir son état" />
        <div className="cg-control-id">
          <span className="va-overline">{device ? device.serial_number : "Aucun dispositif"}</span>
          <strong>{device ? device.name : "Associez vos premières lunettes"}</strong>
        </div>
      </div>
      <div className="cg-control-side">
        <PartInspector selected={part} onSelect={setPart} statusFor={statusFor} />
      </div>
    </section>

    <div className="cg-modules">
      <ModuleTile icon={<Wifi size={19} />} label="Connexion" status={state}>
        <p>{state.description}</p>
      </ModuleTile>
      <ModuleTile icon={<BatteryIcon level={device?.battery_level} />} label="Batterie" status={battery}>
        <div className="cg-module-ring">
          <Ring value={device?.battery_level} size={78} stroke={6} color={TONE_COLOR[battery.tone]} label={device?.battery_level == null ? "—" : `${device.battery_level}%`} />
          <p>{battery.detail}</p>
        </div>
      </ModuleTile>
      <ModuleTile icon={<MapPin size={19} />} label="GPS" status={gps}>
        <p>{gps.detail}</p>
      </ModuleTile>
      <ModuleTile icon={<Clock3 size={19} />} label="Synchronisation" status={sync.tone === "neutral" ? sync : { ...sync, label: sync.tone === "success" ? "À jour" : "En retard" }}>
        <p>{sync.detail}</p>
      </ModuleTile>
      <ModuleTile icon={<Cpu size={19} />} label="Caméra ESP32-CAM" status={esp32}>
        <p>{esp32.detail}</p>
      </ModuleTile>
      <ModuleTile icon={<Camera size={19} />} label="Caméra · dernière détection" status={detection}>
        <p>{detection.detail}</p>
      </ModuleTile>
      <ModuleTile icon={<Radar size={19} />} label="Capteur de distance" status={distance}>
        <p>{distance.detail}</p>
      </ModuleTile>
      <ModuleTile icon={<Bluetooth size={19} />} label="Bluetooth / audio" status={device ? UNREPORTED : { label: "—", tone: "neutral" }}>
        <p>Non remonté par les lunettes pour le moment : aucune valeur n’est inventée.</p>
      </ModuleTile>
    </div>

    <div className="cg-device-grid">
      <Panel title={device ? "Associer d’autres lunettes" : "Associer des lunettes"} icon={Link2}>
        <p className="va-section-description cg-gap">Utilisez le code remis avec le dispositif. Des lunettes déjà associées à un autre compte ne peuvent pas être réclamées.</p>
        <DeviceForm key="new-device" onSaved={() => ctx.refresh()} />
      </Panel>

      {device && <>
        <Panel title="Profil du porteur et des lunettes" icon={UserRound} id="va-device-profile">
          <div className="va-profile-intro">
            <span className="cg-profile-avatar" aria-hidden="true"><UserRound size={30} /></span>
            <div><h3>{device.wearer_name}</h3><p>Accompagné(e) grâce à {device.name}</p></div>
          </div>
          <DeviceForm key={device.id} device={device} onSaved={ctx.refresh} />
        </Panel>

        <Panel title="Téléphone du porteur (GPS)" icon={Smartphone} id="va-device-phone">
          {/* key : un jeton affiché pour une lunette ne doit jamais rester visible sur une autre */}
          <PhoneTokenPanel key={device.id} device={device} positions={ctx.positions} onChanged={ctx.refresh} />
        </Panel>

        <Panel title="Zone de sécurité" icon={ShieldCheck} id="va-device-zone">
          {detailsReady
            ? <SafetyZoneForm key={`${device.id}-${zone?.name}-${zone?.latitude}-${zone?.longitude}-${zone?.radius_m}`} device={device} zone={zone} position={position} onSaved={ctx.refresh} />
            : <p className="va-section-description">Chargement de la zone de sécurité…</p>}
        </Panel>

        <Panel title="Informations du dispositif" icon={Settings2}>
          <dl className="va-definition-list">
            <div><dt>Numéro de série</dt><dd className="va-mono">{device.serial_number}</dd></div>
            <div><dt>Associées depuis le</dt><dd>{dateLabel(device.claimed_at)}</dd></div>
            <div><dt>Dernière transmission</dt><dd>{dateLabel(device.last_seen)}</dd></div>
            <div><dt>Dernière détection</dt><dd>{device.last_detection_at ? `${detection.objects.length ? detection.objects.join(", ") : "Rien détecté"} · ${dateLabel(device.last_detection_at)}` : "Aucune détection reçue"}</dd></div>
            <div><dt>Distance mesurée</dt><dd>{distance.label}</dd></div>
            <div><dt>Caméra ESP32-CAM</dt><dd>{esp32.label}{device.esp32_state?.ip ? ` · ${device.esp32_state.ip}` : ""}</dd></div>
            <div><dt>État enregistré</dt><dd>{state.label}</dd></div>
          </dl>
          <p className="va-note cg-gap-top"><Radio size={17} aria-hidden="true" /> Les transmissions des lunettes s’affichent en direct (et sont revérifiées toutes les 15 secondes). Après 2 minutes sans transmission, l’état devient « Données anciennes ».</p>
          <p className="va-note cg-gap-top"><Cpu size={17} aria-hidden="true" /> Le suivi du module audio s’affichera dès que les lunettes transmettront cette information.</p>
        </Panel>
      </>}
    </div>
  </>;
}
