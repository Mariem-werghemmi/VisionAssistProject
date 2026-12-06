import { Bluetooth, Camera, MapPin, Radar, Vibrate } from "lucide-react";

/**
 * Composants des lunettes VisionAssist, décrits d'après les fonctionnalités du projet.
 * `position` : point d'ancrage du repère interactif dans la scène 3D.
 * `svg` : position (en %) du repère dans l'illustration de repli sans WebGL.
 */
export const GLASSES_PARTS = [
  {
    id: "camera",
    label: "Caméra",
    title: "Caméra frontale",
    icon: Camera,
    color: "#22d3ee",
    position: [-1.2, 0.16, 0.12],
    view: [-2.2, 0.8, 3.4],
    svg: [14, 30],
    summary: "Capture et analyse de l'environnement.",
    details: "Intégrée discrètement au coin de la monture, elle filme la scène devant le porteur. Les objets reconnus sont transformés en description vocale en français, et la fusion avec les capteurs confirme les obstacles pour limiter les fausses alertes.",
  },
  {
    id: "sensors",
    label: "Capteurs",
    title: "Capteurs de proximité",
    icon: Radar,
    color: "#2dd4bf",
    position: [1.2, 0.16, 0.12],
    view: [2.2, 0.8, 3.4],
    svg: [86, 30],
    summary: "Détection des obstacles à hauteur de visage.",
    details: "Ils surveillent en continu l'espace devant le visage, une zone que la canne ne couvre pas : branches, panneaux en hauteur, portes entrouvertes.",
  },
  {
    id: "gps",
    label: "GPS",
    title: "Module GPS",
    icon: MapPin,
    color: "#34d399",
    position: [-1.32, 0.12, -0.75],
    view: [-3.9, 1.2, 0.8],
    svg: [8, 52],
    summary: "Géolocalisation du porteur.",
    details: "Les coordonnées sont transmises avec la clé propre aux lunettes. Le proche retrouve la dernière position reçue, l'historique des trajets et les sorties de zone de sécurité.",
  },
  {
    id: "vibration",
    label: "Vibrations",
    title: "Modules vibrants",
    icon: Vibrate,
    color: "#fbbf24",
    position: [1.3, 0.1, -1.65],
    view: [3.6, 1.4, -1.6],
    svg: [94, 60],
    summary: "Avertissement immédiat par vibrations.",
    details: "Un vibreur à gauche, un à droite : ils indiquent la direction de l'obstacle, avec une intensité liée à la distance. Ils restent actifs même sans réseau.",
  },
  {
    id: "bluetooth",
    label: "Bluetooth",
    title: "Audio Bluetooth",
    icon: Bluetooth,
    color: "#22d3ee",
    position: [1.32, 0.14, -0.75],
    view: [3.9, 1.0, 0.9],
    svg: [78, 52],
    summary: "Transmission des informations audio.",
    details: "La description vocale est transmise par conduction osseuse ou vers un écouteur, sans couvrir les sons de l'environnement.",
  },
];
