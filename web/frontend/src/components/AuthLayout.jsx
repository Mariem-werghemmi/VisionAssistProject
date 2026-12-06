import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "motion/react";
import { BellRing, MapPin, ShieldCheck } from "lucide-react";
import { Logo } from "./ui";
import ThemeToggle from "./ThemeToggle";
import GlassesViewer from "./three/GlassesViewer";
import "../styles/auth.css";

const POINTS = [
  { icon: MapPin, text: "Dernière position reçue et trajets récents" },
  { icon: BellRing, text: "Batterie faible, sortie de zone, perte de connexion" },
  { icon: ShieldCheck, text: "Accès réservé aux lunettes rattachées à votre compte" },
];

function useWideScreen() {
  const query = "(min-width: 960px)";
  const [wide, setWide] = useState(() => window.matchMedia?.(query).matches ?? true);
  useEffect(() => {
    const media = window.matchMedia?.(query);
    if (!media) return undefined;
    const update = () => setWide(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return wide;
}

export default function AuthLayout({ title, subtitle, eyebrow, children }) {
  const wide = useWideScreen();
  useEffect(() => { document.title = `${title} · VisionAssist`; }, [title]);
  return (
    <div className="au-page">
      <a href="#au-form" className="skip-link">Aller au formulaire</a>
      <main className="au-main" id="au-form">
        <div className="au-top">
          <Link to="/" className="au-brand" aria-label="VisionAssist, retour à l'accueil"><Logo /></Link>
          <ThemeToggle />
        </div>
        <motion.div
          className="au-card"
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
        >
          <span className="va-overline">{eyebrow}</span>
          <h1>{title}</h1>
          {subtitle && <p className="au-sub">{subtitle}</p>}
          {children}
        </motion.div>
        <p className="au-legal">VisionAssist · Prototype universitaire de lunette intelligente</p>
      </main>
      {wide && (
        <aside className="au-visual va-on-dark" aria-label="Présentation de VisionAssist">
          <div className="au-visual-grid" aria-hidden="true" />
          <div className="au-visual-stage">
            <GlassesViewer hotspots={false} zoom={false} label="Lunettes VisionAssist en 3D" />
          </div>
          <div className="au-visual-copy">
            <h2>Veillez sur votre proche,<br /><span className="au-gradient">même à distance.</span></h2>
            <ul>
              {POINTS.map(({ icon: Icon, text }, index) => (
                <motion.li key={text} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.4 + index * 0.12, duration: 0.6 }}>
                  <span><Icon size={17} aria-hidden="true" /></span>{text}
                </motion.li>
              ))}
            </ul>
          </div>
        </aside>
      )}
    </div>
  );
}
