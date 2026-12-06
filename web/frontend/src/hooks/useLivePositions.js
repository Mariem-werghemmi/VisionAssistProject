import { useEffect, useRef, useState } from "react";
import client, { TOKEN_KEY } from "../api/client";

/** URL WebSocket déduite de l'adresse de l'API (http → ws, https → wss). */
export function liveUrl(deviceId) {
  const base = new URL(client.defaults.baseURL, window.location.href);
  base.protocol = base.protocol === "https:" ? "wss:" : "ws:";
  base.pathname = `${base.pathname.replace(/\/$/, "")}/ws/devices/${deviceId}`;
  return base.toString();
}

/**
 * Abonnement temps réel aux positions d'une paire de lunettes.
 * - s'authentifie par un premier message (le jeton n'est pas dans l'URL) ;
 * - se reconnecte automatiquement avec un délai croissant (1 s → 30 s) ;
 * - transmet aussi l'état de la lunette (statut, détection) à onDevice ;
 * - renvoie l'état : "off" (aucune lunette), "connecting", "live" ou "offline".
 */
export default function useLivePositions(deviceId, onPosition, onDevice) {
  const [status, setStatus] = useState("off");
  const handler = useRef(onPosition);
  const deviceHandler = useRef(onDevice);
  useEffect(() => { handler.current = onPosition; }, [onPosition]);
  useEffect(() => { deviceHandler.current = onDevice; }, [onDevice]);

  useEffect(() => {
    if (!deviceId || typeof WebSocket === "undefined") return undefined;
    let socket;
    let retry;
    let ping;
    let attempts = 0;
    let closed = false;

    const connect = () => {
      const token = localStorage.getItem(TOKEN_KEY);
      if (!token) { setStatus("offline"); return; }
      setStatus("connecting");
      socket = new WebSocket(liveUrl(deviceId));
      socket.onopen = () => socket.send(JSON.stringify({ type: "auth", token }));
      socket.onmessage = (event) => {
        let message;
        try { message = JSON.parse(event.data); } catch { return; }
        if (message.type === "ready") {
          attempts = 0;
          setStatus("live");
          ping = window.setInterval(() => socket.readyState === WebSocket.OPEN && socket.send('{"type":"ping"}'), 25000);
        } else if (message.type === "position" && message.position) {
          handler.current?.(message.device_id, message.position);
        } else if (message.type === "device" && message.device) {
          // Statut, batterie et dernière détection transmis par les lunettes.
          deviceHandler.current?.(message.device_id, message.device);
        }
      };
      socket.onclose = (event) => {
        window.clearInterval(ping);
        if (closed) return;
        setStatus("offline");
        // Accès refusé : inutile d'insister (session expirée, lunettes retirées…).
        if (event.code === 4401 || event.code === 4404) return;
        attempts += 1;
        retry = window.setTimeout(connect, Math.min(30000, 1000 * 2 ** Math.min(attempts, 5)));
      };
      socket.onerror = () => { /* la fermeture qui suit déclenche la reconnexion */ };
    };

    connect();
    return () => {
      closed = true;
      window.clearTimeout(retry);
      window.clearInterval(ping);
      socket?.close();
    };
  }, [deviceId]);

  return deviceId ? status : "off";
}
