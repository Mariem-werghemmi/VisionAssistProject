export function dateLabel(value, options = {}) {
  if (!value) return "Aucune donnée reçue";
  return new Intl.DateTimeFormat("fr-FR", {
    day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", ...options,
  }).format(new Date(value));
}

export function ageLabel(value, now) {
  if (!value) return "Jamais synchronisées";
  const seconds = Math.max(0, Math.floor((now - new Date(value).getTime()) / 1000));
  if (seconds < 60) return "Il y a moins d’une minute";
  if (seconds < 3600) return `Il y a ${Math.floor(seconds / 60)} min`;
  if (seconds < 86400) return `Il y a ${Math.floor(seconds / 3600)} h`;
  return dateLabel(value);
}

export function connectionState(device, now, apiError = false) {
  if (!device) return { label: "À associer", tone: "neutral", description: "Associez vos premières lunettes" };
  if (!device.is_active) return { label: "Désactivées", tone: "warning", description: "Contactez votre fournisseur" };
  if (apiError) return { label: "État non vérifié", tone: "warning", description: "La synchronisation avec le serveur a échoué" };
  if (device.status === "error") return { label: "Erreur technique", tone: "danger", description: "Un problème est signalé par les lunettes" };
  if (!device.last_seen) return { label: "En attente", tone: "neutral", description: "Aucune transmission des lunettes" };
  if (device.status === "offline") return { label: "Déconnectées", tone: "warning", description: "Déconnexion signalée par les lunettes" };
  if (now - new Date(device.last_seen).getTime() > 120000) {
    return { label: "Données anciennes", tone: "warning", description: "Aucune transmission depuis plus de 2 min" };
  }
  return { label: "Connectées", tone: "success", description: "Transmission reçue il y a moins de 2 min" };
}

export function currentAlerts(device, position, now, apiError, zone) {
  if (!device) return [];
  const state = connectionState(device, now, apiError);
  const result = [];
  if (["warning", "danger"].includes(state.tone)) result.push({ id: "connection", message: state.description, tone: state.tone });
  if (device.battery_level !== null && device.battery_level <= 20) {
    result.push({ id: "battery", message: `Dernière batterie reçue : ${device.battery_level} %. Recharge conseillée.`, tone: "warning" });
  }
  if (!position) {
    const prolonged = device.claimed_at && now - new Date(device.claimed_at).getTime() > 300000;
    result.push({ id: "gps", message: "Aucune position GPS reçue pour ces lunettes.", tone: prolonged ? "warning" : "neutral" });
  }
  else if (now - new Date(position.recorded_at).getTime() > 300000) {
    result.push({ id: "gps", message: "La dernière position GPS date de plus de 5 minutes.", tone: "warning" });
  }
  if (position && zone) {
    const rad = (value) => value * Math.PI / 180;
    const a = Math.sin(rad(zone.latitude - position.latitude) / 2) ** 2
      + Math.cos(rad(position.latitude)) * Math.cos(rad(zone.latitude))
      * Math.sin(rad(zone.longitude - position.longitude) / 2) ** 2;
    const distance = 6371000 * 2 * Math.asin(Math.sqrt(Math.min(1, a)));
    if (distance > zone.radius_m) result.push({ id: "zone", message: `La dernière position reçue se trouve hors de la zone « ${zone.name} ».`, tone: "warning" });
  }
  return result;
}
