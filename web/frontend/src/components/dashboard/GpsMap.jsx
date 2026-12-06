import { useEffect, useRef, useState } from "react";
import { Circle, MapContainer, Marker, Polyline, Popup, TileLayer, useMap } from "react-leaflet";
import { divIcon, latLng } from "leaflet";
import { Crosshair, MapPin, UserRound } from "lucide-react";
import { dateLabel } from "./format";
import "leaflet/dist/leaflet.css";

const personIcon = divIcon({
  className: "va-person-marker",
  html: '<i class="va-marker-pulse"></i><i class="va-marker-pulse late"></i><span><svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="7" r="4"/><path d="M5 22v-3a7 7 0 0 1 14 0v3"/></svg></span>',
  iconSize: [48, 48], iconAnchor: [24, 24], popupAnchor: [0, -28],
});

function MapController({ position, deviceId, recenter }) {
  const map = useMap();
  const lastDevice = useRef(null);
  const lastRecenter = useRef(recenter);
  useEffect(() => {
    if (position && (lastDevice.current !== deviceId || lastRecenter.current !== recenter)) {
      map.setView([position.latitude, position.longitude], 16);
      lastDevice.current = deviceId;
    }
    lastRecenter.current = recenter;
  }, [position, deviceId, recenter, map]);
  useEffect(() => {
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(map.getContainer());
    return () => observer.disconnect();
  }, [map]);
  return null;
}

const SOURCE_LABELS = { phone: "Position du téléphone", glasses: "Position des lunettes" };

/**
 * Marqueur du porteur : glisse vers chaque nouvelle position (temps réel) au lieu de sauter.
 * La position initiale est figée dans l'état ; les déplacements passent par setLatLng.
 */
function LivePosition({ position, device }) {
  const map = useMap();
  const marker = useRef(null);
  const accuracy = useRef(null);
  const [initial] = useState(() => [position.latitude, position.longitude]);
  useEffect(() => {
    const target = latLng(position.latitude, position.longitude);
    const from = marker.current?.getLatLng();
    if (!marker.current || !from || from.equals(target)) return undefined;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const place = (point) => { marker.current?.setLatLng(point); accuracy.current?.setLatLng(point); };
    if (!map.getBounds().pad(-0.15).contains(target)) map.panTo(target, { animate: !reduced, duration: 0.8 });
    if (reduced) { place(target); return undefined; }
    let frame;
    const start = performance.now();
    const step = (time) => {
      const t = Math.min(1, (time - start) / 900);
      const k = 1 - Math.pow(1 - t, 3);
      place(latLng(from.lat + (target.lat - from.lat) * k, from.lng + (target.lng - from.lng) * k));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [position.latitude, position.longitude, map]);
  useEffect(() => { accuracy.current?.setRadius(position.accuracy_m || 0); }, [position.accuracy_m]);
  return <>
    <Circle ref={accuracy} center={initial} radius={position.accuracy_m || 0} pathOptions={{ color: "#0d9488", weight: 1, fillOpacity: position.accuracy_m ? 0.14 : 0, opacity: position.accuracy_m ? 1 : 0 }} />
    <Marker ref={marker} position={initial} icon={personIcon}>
      <Popup><strong>{device?.wearer_name}</strong><br />{SOURCE_LABELS[position.source] ?? "Dernière position reçue"}<br />{dateLabel(position.recorded_at)}</Popup>
    </Marker>
  </>;
}

export default function GpsMap({ device, positions, zone, showHistory, stale }) {
  const [recenter, setRecenter] = useState(0);
  const [tileError, setTileError] = useState(false);
  const position = positions.at(-1);
  return <div className="va-map-wrap">
    <MapContainer center={[34, 9]} zoom={6} scrollWheelZoom={false} className="va-map" aria-label="Carte de suivi GPS">
      <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        eventHandlers={{ tileerror: () => setTileError(true) }} />
      <MapController position={position} deviceId={device?.id} recenter={recenter} />
      {showHistory && positions.length > 1 && <Polyline positions={positions.map((p) => [p.latitude, p.longitude])} pathOptions={{ color: "#2fe3f0", weight: 4, opacity: 0.85, dashArray: "2 10", lineCap: "round" }} />}
      {zone && <Circle center={[zone.latitude, zone.longitude]} radius={zone.radius_m} pathOptions={{ color: "#9d84ff", fillColor: "#9d84ff", fillOpacity: 0.08, weight: 2, dashArray: "6 8" }}><Popup>{zone.name} · rayon {zone.radius_m} m</Popup></Circle>}
      {position && <LivePosition position={position} device={device} />}
    </MapContainer>
    {!position && <div className="va-map-empty"><span className="va-empty-icon"><MapPin size={26} /></span>
      <strong>{device ? "En attente d’une position GPS" : "Chaque trajet commence par un lien"}</strong>
      <p>{device ? "La position de votre proche apparaîtra dès la première transmission de son téléphone ou de ses lunettes." : "Associez les lunettes de votre proche pour retrouver sa dernière position ici."}</p>
      <span className="va-pill neutral">Vue générale · aucune position reçue</span>
    </div>}
    {position && <div className="va-map-person"><span><UserRound size={18} /></span><div><strong>{device?.wearer_name}</strong><small>{stale ? "Dernière position connue · ancienne" : SOURCE_LABELS[position.source] ?? "Dernière position reçue"}</small></div></div>}
    <button type="button" className="va-map-recenter" disabled={!position} onClick={() => setRecenter((value) => value + 1)} title="Recentrer sur la dernière position"><Crosshair size={18} /> Recentrer</button>
    {tileError && <p className="va-map-error" role="status">Fond de carte indisponible. Vérifiez votre connexion Internet. Les coordonnées restent consultables ci-dessous.</p>}
  </div>;
}
