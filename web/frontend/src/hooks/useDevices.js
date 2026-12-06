import { useCallback, useEffect, useState } from "react";
import { getDeviceDetails, listDevices } from "../api/devices";
import { getErrorMessage } from "../api/client";

export default function useDevices(onUnauthorized) {
  const [devices, setDevices] = useState([]);
  // Choix explicite de l'utilisateur : seul ce choix relance le chargement.
  const [requestedId, setRequestedId] = useState("");
  // Lunettes réellement affichées (choix de l'utilisateur, ou les premières de la liste).
  const [selectedId, setSelectedId] = useState("");
  const [hours, setHours] = useState(24);
  const [details, setDetails] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [updatedAt, setUpdatedAt] = useState(null);
  const [revision, setRevision] = useState(0);
  const [now, setNow] = useState(Date.now());
  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  // Position reçue en temps réel (WebSocket) : ajoutée sans attendre la prochaine actualisation.
  const pushPosition = useCallback((deviceId, position) => {
    setDetails((current) => {
      if (!current || current.id !== deviceId || current.positions.some((p) => p.id === position.id)) return current;
      const positions = [...current.positions, position]
        .sort((a, b) => new Date(a.recorded_at) - new Date(b.recorded_at));
      return { ...current, positions };
    });
    setNow(Date.now());
  }, []);
  // État de la lunette reçu en temps réel : statut « connectées » sans attendre 15 s.
  const pushDevice = useCallback((deviceId, update) => {
    setDevices((current) => current.map((item) => (item.id === deviceId ? { ...item, ...update } : item)));
    setNow(Date.now());
  }, []);
  const selectDevice = useCallback((id) => {
    setRequestedId(id);
    setSelectedId(id);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let timer;
    async function fetchData() {
      setRefreshing(true);
      try {
        const list = await listDevices(controller.signal);
        const id = list.find((item) => String(item.id) === requestedId)?.id ?? list[0]?.id;
        const next = id ? await getDeviceDetails(id, hours, controller.signal) : null;
        if (controller.signal.aborted) return;
        setDevices(list);
        setDetails(next);
        setSelectedId(id ? String(id) : "");
        setUpdatedAt(Date.now());
        setNow(Date.now());
        setError("");
      } catch (err) {
        if (!controller.signal.aborted) {
          if (err?.response?.status === 401) onUnauthorized();
          else setError(getErrorMessage(err));
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
          setRefreshing(false);
          timer = window.setTimeout(fetchData, 15000);
        }
      }
    }
    fetchData();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [requestedId, hours, revision, onUnauthorized]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15000);
    return () => window.clearInterval(timer);
  }, []);

  const device = devices.find((item) => String(item.id) === selectedId) ?? null;
  const ready = details?.id === device?.id && details?.hours === hours;
  return {
    devices, device, selectedId, setSelectedId: selectDevice, hours, setHours,
    positions: ready ? details.positions : [], events: ready ? details.events : [],
    zone: ready ? details.zone : null, detailsReady: Boolean(ready),
    loading, refreshing, error, updatedAt, now, refresh, pushPosition, pushDevice,
  };
}
