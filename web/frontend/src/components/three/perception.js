/* Scène de démonstration : objets placés à la main pour expliquer la perception des lunettes.
   Aucune de ces données ne provient d'un dispositif réel. */
export const VIEWER = [0, 0, 0.6];

export const SCENE_OBJECTS = [
  { id: "pole", label: "Poteau", kind: "pole", position: [-1.3, 0, -1.6], risk: "obstacle" },
  { id: "sign", label: "Panneau en hauteur", kind: "sign", position: [1.0, 0, -1.9], risk: "danger" },
  { id: "step", label: "Marche descendante", kind: "step", position: [0.1, 0, -3.7], risk: "danger" },
  { id: "person", label: "Personne", kind: "person", position: [2.4, 0, -4.4], risk: "info" },
  { id: "door", label: "Porte d'entrée", kind: "door", position: [-2.5, 0, -4.8], risk: "info" },
  { id: "bench", label: "Banc", kind: "bench", position: [2.7, 0, -1.3], risk: "obstacle" },
];

export function geometryOf(object) {
  const dx = object.position[0] - VIEWER[0];
  const dz = object.position[2] - VIEWER[2];
  const distance = Math.hypot(dx, dz);
  // 0 = droit devant, positif = à droite.
  const angle = Math.atan2(dx, -dz);
  const side = Math.abs(angle) < 0.22 ? "devant vous" : angle > 0 ? "à droite" : "à gauche";
  return { distance, angle, side };
}

export function describe(object) {
  const { distance, side } = geometryOf(object);
  const meters = distance.toLocaleString("fr-FR", { maximumFractionDigits: 1, minimumFractionDigits: 1 });
  const phrases = {
    pole: `Poteau à ${meters} mètre${distance >= 2 ? "s" : ""}, ${side}.`,
    sign: `Attention, panneau en hauteur ${side}, à ${meters} mètres.`,
    step: `Marche descendante ${side}, à ${meters} mètres.`,
    person: `Une personne ${side}, à ${meters} mètres.`,
    door: `Porte d'entrée ${side}, à ${meters} mètres.`,
    bench: `Banc ${side}, à ${meters} mètre${distance >= 2 ? "s" : ""}.`,
  };
  return { meters, side, phrase: phrases[object.kind] };
}
