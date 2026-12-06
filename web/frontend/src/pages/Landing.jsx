import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion, useScroll, useTransform } from "motion/react";
import {
  ArrowRight, AudioLines, Camera, ChevronDown, Glasses, KeyRound, Lock, Mail, MapPin, Menu, Navigation,
  Radar, Send, ShieldCheck, Sparkles, UserCheck, Users, Vibrate, X,
} from "lucide-react";
import { useAuth } from "../hooks/useAuth";
import { homePath } from "../context/roles";
import { Logo, Reveal } from "../components/ui";
import ThemeToggle from "../components/ThemeToggle";
import { GLASSES_PARTS } from "../components/three/parts";
import "../styles/landing.css";

import portrait from "../assets/photos/portrait-lunettes.webp";
import detectionJardiniere from "../assets/photos/detection-jardiniere.webp";
import suiviGps from "../assets/photos/suivi-gps-telephone.webp";
import audioRue from "../assets/photos/assistance-audio-rue.webp";
import produit from "../assets/photos/lunettes-produit.webp";
import detectionCanne from "../assets/photos/detection-canne.webp";
import cameraAr from "../assets/photos/camera-ar.webp";
import navigationVue from "../assets/photos/navigation-vue.webp";
import audioPortrait from "../assets/photos/assistance-audio-portrait.webp";
import vibrationBranche from "../assets/photos/vibration-branche.webp";

const GlassesViewer = lazy(() => import("../components/three/GlassesViewer"));
const CONTACT_EMAIL = import.meta.env?.VITE_CONTACT_EMAIL ?? "";
const ease = [0.22, 1, 0.36, 1];

const LINKS = [
  ["Technologie", "#technologie"],
  ["Vision", "#vision"],
  ["Mobilité", "#mobilite"],
  ["Impact", "#impact"],
  ["Confiance", "#confiance"],
  ["Contact", "#contact"],
];

const HERO_PANELS = [
  { id: "obstacle", icon: Radar, title: "Obstacle détecté", text: "Signalé avant le contact", depth: 1.4, className: "p1" },
  { id: "camera", icon: Camera, title: "Caméra & IA", text: "Objets reconnus", depth: 0.8, className: "p2" },
  { id: "gps", icon: Navigation, title: "Navigation GPS", text: "Position partagée", depth: 1.1, className: "p3" },
  { id: "audio", icon: AudioLines, title: "Assistance audio", text: "La scène décrite", depth: 0.6, className: "p4" },
  { id: "haptic", icon: Vibrate, title: "Retour haptique", text: "Gauche · droite", depth: 1.25, className: "p5" },
];

const CHAPTERS = [
  { id: "camera", kicker: "Voir", title: "Une caméra qui comprend la scène.", effect: "Balayage de la scène" },
  { id: "sensors", kicker: "Anticiper", title: "Des ondes qui sentent l'obstacle avant vous.", effect: "Ondes de proximité" },
  { id: "gps", kicker: "Se repérer", title: "Une position, un trajet, un proche rassuré.", effect: "Trajet spatial" },
  { id: "bluetooth", kicker: "Entendre", title: "Une voix discrète qui décrit l'essentiel.", effect: "Ondes sonores" },
  { id: "vibration", kicker: "Ressentir", title: "Une vibration qui indique la direction.", effect: "Vibrations directionnelles" },
];

const SECURITY = [
  { icon: Lock, title: "Mots de passe hachés", text: "Jamais stockés en clair." },
  { icon: UserCheck, title: "Accès limité au proche concerné", text: "Chaque proche ne voit que ses lunettes." },
  { icon: KeyRound, title: "Lunette authentifiée", text: "Chaque lunette possède sa propre clé." },
  { icon: ShieldCheck, title: "Données maîtrisées", text: "Position et images réservées aux personnes autorisées." },
];

const QUESTIONS = [
  ["Le porteur a-t-il besoin d'un compte ?", "Non. Le porteur utilise uniquement la lunette. C'est le proche qui gère le compte et le suivi."],
  ["Comment rattacher une lunette à mon compte ?", "Créez votre compte, ouvrez « Mes lunettes » et saisissez le code imprimé sur la boîte."],
  ["Que se passe-t-il si le réseau est coupé ?", "Les vibrations restent actives. La description vocale et le suivi demandent une connexion."],
  ["Plusieurs proches peuvent-ils suivre la même personne ?", "C'est une extension prévue : le proche responsable pourra inviter d'autres proches."],
  ["Qui peut voir la position du porteur ?", "Les proches rattachés à la lunette, et l'équipe d'administration pour le dépannage."],
];

function ParallaxPhoto({ src, alt, className = "", strength = 40, children, priority = false }) {
  const ref = useRef(null);
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const y = useTransform(scrollYProgress, [0, 1], [-strength, strength]);
  return (
    <div ref={ref} className={`lp-photo ${className}`}>
      <motion.img src={src} alt={alt} style={reduced ? undefined : { y, scale: 1.08 }} loading={priority ? "eager" : "lazy"} decoding="async" />
      {children}
    </div>
  );
}

function Navbar() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  return (
    <header className={`lp-nav ${scrolled ? "scrolled" : ""} ${open ? "open" : ""}`}>
      <div className="lp-container lp-nav-inner">
        <Link to="/" className="lp-brand" aria-label="VisionAssist, accueil"><Logo /></Link>
        <nav id="lp-menu" className="lp-nav-links" aria-label="Navigation principale">
          {LINKS.map(([label, href]) => <a key={href} href={href} onClick={() => setOpen(false)}>{label}</a>)}
          {!user && <Link to="/login" className="lp-only-mobile" onClick={() => setOpen(false)}>Connexion</Link>}
        </nav>
        <div className="lp-nav-actions">
          <ThemeToggle />
          {user ? (
            <Link to={homePath(user)} className="va-button small">Mon espace <ArrowRight size={15} /></Link>
          ) : (
            <>
              <Link to="/login" className="va-button ghost small lp-hide-sm">Connexion</Link>
              <Link to="/register" className="va-button small lp-hide-sm">Créer un compte</Link>
            </>
          )}
          <button
            className="va-icon-button lp-nav-toggle"
            aria-label={open ? "Fermer le menu" : "Ouvrir le menu"}
            aria-expanded={open}
            aria-controls="lp-menu"
            onClick={() => setOpen(!open)}
          >
            {open ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>
    </header>
  );
}

/* ---------- 1. Hero ---------- */
function Hero() {
  const ref = useRef(null);
  const onPointerMove = (event) => {
    const rect = ref.current.getBoundingClientRect();
    ref.current.style.setProperty("--px", ((event.clientX - rect.left) / rect.width - 0.5).toFixed(3));
    ref.current.style.setProperty("--py", ((event.clientY - rect.top) / rect.height - 0.5).toFixed(3));
  };
  return (
    <section ref={ref} className="lp-hero" onPointerMove={onPointerMove}>
      <div className="lp-hero-aura" aria-hidden="true"><span /><span /><span /></div>
      <div className="lp-hero-grid-bg" aria-hidden="true" />
      <div className="lp-container lp-hero-layout">
        <div className="lp-hero-copy">
          <motion.span className="lp-badge" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}>
            <Sparkles size={15} aria-hidden="true" /> L'avenir de la mobilité accessible
          </motion.span>
          <h1>
            <motion.span className="lp-h1-line" initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1, delay: 0.1, ease }}>Voir le monde</motion.span>
            <motion.span className="lp-h1-line lp-gradient" initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1, delay: 0.25, ease }}>autrement.</motion.span>
          </h1>
          <motion.p className="lp-lead" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.45, ease }}>
            Des lunettes intelligentes qui détectent les obstacles, décrivent l'environnement et relient
            les personnes malvoyantes à leurs proches.
          </motion.p>
          <motion.div className="lp-cta-row" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.6, ease }}>
            <a href="#technologie" className="va-button large">Explorer les lunettes <ArrowRight size={18} /></a>
            <Link to="/register" className="va-button secondary large">Créer un compte proche</Link>
          </motion.div>
        </div>

        <motion.div className="lp-hero-stage" initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 1.4, ease }}>
          <div className="lp-hero-orbit" aria-hidden="true"><span /><span /></div>
          <Suspense fallback={null}>
            <GlassesViewer hotspots={false} zoom={false} label="Lunettes VisionAssist en 3D" />
          </Suspense>
          {HERO_PANELS.map(({ id, icon: Icon, title, text, depth, className }, index) => (
            <motion.div
              key={id}
              className={`lp-spatial ${className}`}
              style={{ "--depth": depth }}
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 0.8 + index * 0.15, duration: 0.8, ease }}
            >
              <span className="lp-spatial-icon"><Icon size={17} aria-hidden="true" /></span>
              <span><strong>{title}</strong><small>{text}</small></span>
              <i className="lp-spatial-link" aria-hidden="true" />
            </motion.div>
          ))}
        </motion.div>
      </div>
      <a className="lp-scroll-cue" href="#technologie" aria-label="Découvrir la technologie"><span /><ChevronDown size={18} /></a>
    </section>
  );
}

/* ---------- 2. Exposition technologique (scène 3D fixe + chapitres) ---------- */
function Exhibition() {
  const [active, setActive] = useState("camera");
  const refs = useRef([]);
  useEffect(() => {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => { if (entry.isIntersecting) setActive(entry.target.dataset.chapter); });
    }, { rootMargin: "-45% 0px -45% 0px" });
    refs.current.forEach((node) => node && observer.observe(node));
    return () => observer.disconnect();
  }, []);
  const index = CHAPTERS.findIndex((c) => c.id === active);
  const part = GLASSES_PARTS.find((p) => p.id === active);
  return (
    <section className="lp-exhibit" id="technologie">
      <div className="lp-container">
        <Reveal className="lp-head">
          <span className="lp-eyebrow">À l'intérieur de VisionAssist</span>
          <h2>Cinq sens augmentés,<br />une monture discrète.</h2>
          <p>Faites défiler : chaque composant s'illumine et révèle son rôle. Vous pouvez aussi toucher les repères sur les lunettes.</p>
        </Reveal>
        <div className="lp-exhibit-layout">
          <div className="lp-exhibit-stage">
            <div className="lp-exhibit-frame">
              <Suspense fallback={null}>
                <GlassesViewer selected={active} onSelect={(id) => id && setActive(id)} zoom={false} label="Exploration des composants des lunettes en 3D" />
              </Suspense>
              <div className="lp-hud" aria-hidden="true">
                <span className="lp-hud-index">{String(index + 1).padStart(2, "0")}<small> / 05</small></span>
                <span className="lp-hud-label">{CHAPTERS[index]?.effect}</span>
                <span className="lp-hud-bar"><i style={{ width: `${((index + 1) / CHAPTERS.length) * 100}%` }} /></span>
              </div>
              <AnimatePresence mode="wait">
                <motion.div key={active} className="lp-hud-part" style={{ "--c": part.color }} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.35 }}>
                  <part.icon size={16} aria-hidden="true" /> {part.title}
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
          <ol className="lp-chapters">
            {CHAPTERS.map((chapter, i) => {
              const p = GLASSES_PARTS.find((item) => item.id === chapter.id);
              return (
                <li key={chapter.id} ref={(node) => { refs.current[i] = node; }} data-chapter={chapter.id} className={active === chapter.id ? "active" : ""} style={{ "--c": p.color }}>
                  <span className="lp-chapter-kicker"><b>{String(i + 1).padStart(2, "0")}</b>{chapter.kicker}</span>
                  <h3>{chapter.title}</h3>
                  <p>{p.details}</p>
                  <button type="button" className="lp-chapter-focus" onClick={() => setActive(chapter.id)} aria-pressed={active === chapter.id}>
                    <p.icon size={15} aria-hidden="true" /> Voir {p.label.toLowerCase()} sur les lunettes
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </section>
  );
}

/* ---------- 3. Vision intelligente ---------- */
function IntelligentVision() {
  return (
    <section className="lp-vision" id="vision">
      <ParallaxPhoto src={detectionCanne} alt="Personne avec une canne blanche ; une jardinière en pierre est détectée et encadrée" className="lp-vision-main" strength={50}>
        <span className="lp-ar-grid" aria-hidden="true" />
        <motion.span className="lp-ar-tag" initial={{ opacity: 0, y: 12 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-20%" }} transition={{ delay: 0.3, duration: 0.7 }}>
          <i /> Obstacle bas · signalé avant le contact
        </motion.span>
      </ParallaxPhoto>
      <div className="lp-container lp-vision-layout">
        <Reveal className="lp-vision-copy">
          <span className="lp-eyebrow">Vision intelligente</span>
          <h2>Ce que la canne ne voit pas, les lunettes le signalent.</h2>
          <p>
            Panneaux en hauteur, branches, jardinières, portes entrouvertes : la caméra reconnaît les éléments
            et les capteurs mesurent leur distance. La fusion des deux limite les fausses alertes.
          </p>
        </Reveal>
        <div className="lp-vision-stack">
          <Reveal className="lp-vision-card c1" delay={0.1}>
            <img src={cameraAr} alt="Gros plan sur la caméra des lunettes encadrée par une interface de détection" loading="lazy" />
            <span>Caméra & reconnaissance</span>
          </Reveal>
          <Reveal className="lp-vision-card c2" delay={0.2}>
            <img src={detectionJardiniere} alt="Jardinière détectée dans une ruelle, avec sa distance affichée" loading="lazy" />
            <span>Distance estimée</span>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

/* ---------- 4. Mobilité ---------- */
function Mobility() {
  return (
    <section className="lp-mobility" id="mobilite">
      <div className="lp-container lp-mobility-layout">
        <Reveal className="lp-mobility-copy">
          <span className="lp-eyebrow">Mobilité & indépendance</span>
          <h2>Chaque trajet devient une route lisible.</h2>
          <p>Le porteur avance guidé par les vibrations et la voix. Le proche, lui, retrouve la dernière position reçue, l'historique des trajets et les sorties de zone de sécurité.</p>
          <ul className="lp-mobility-points">
            <li><MapPin size={17} aria-hidden="true" /> Dernière position et précision</li>
            <li><Navigation size={17} aria-hidden="true" /> Historique des trajets jusqu'à 7 jours</li>
            <li><ShieldCheck size={17} aria-hidden="true" /> Alerte en cas de sortie de zone</li>
          </ul>
        </Reveal>
        <Reveal className="lp-map-scene" delay={0.1}>
          <svg viewBox="0 0 600 440" className="lp-map-svg" role="img" aria-label="Illustration : trajet animé sur un plan de ville">
            <g className="lp-map-blocks">
              {[[40, 40, 150, 90], [220, 30, 120, 120], [370, 50, 190, 80], [40, 170, 110, 150], [180, 190, 170, 90], [380, 160, 180, 130], [60, 350, 210, 60], [300, 320, 120, 90], [450, 330, 120, 80]].map(([x, y, w, h]) => (
                <rect key={`${x}-${y}`} x={x} y={y} width={w} height={h} rx="14" />
              ))}
            </g>
            <circle cx="470" cy="230" r="70" className="lp-map-zone" />
            <path className="lp-map-route-bg" d="M70 400 C 120 330, 170 320, 200 300 S 300 160, 360 150 S 460 220, 470 230" />
            <path className="lp-map-route" d="M70 400 C 120 330, 170 320, 200 300 S 300 160, 360 150 S 460 220, 470 230" />
            <circle cx="70" cy="400" r="7" className="lp-map-start" />
            <g className="lp-map-pin" transform="translate(470 230)">
              <circle r="26" className="lp-map-ping" />
              <circle r="26" className="lp-map-ping late" />
              <circle r="11" className="lp-map-dot" />
            </g>
          </svg>
          <div className="lp-map-photo">
            <img src={navigationVue} alt="Itinéraire tracé dans une ruelle, vu à travers les lunettes" loading="lazy" />
          </div>
          <div className="lp-map-phone">
            <img src={suiviGps} alt="Téléphone affichant la position et le trajet sur une carte" loading="lazy" />
          </div>
          <span className="lp-map-chip"><i /> Illustration du suivi de trajet</span>
        </Reveal>
      </div>
    </section>
  );
}

/* ---------- 5. Impact humain ---------- */
function HumanImpact() {
  return (
    <section className="lp-impact" id="impact">
      <div className="lp-container">
        <Reveal className="lp-head centered">
          <span className="lp-eyebrow">Impact humain</span>
          <h2>Plus d'autonomie. Plus de confiance.<br />Toujours relié.</h2>
        </Reveal>
        <div className="lp-mosaic">
          <ParallaxPhoto src={portrait} alt="Femme souriante portant les lunettes dans une rue ensoleillée" className="m1" strength={30} />
          <ParallaxPhoto src={audioPortrait} alt="Femme portant les lunettes, ondes sonores près de l'oreille" className="m2" strength={20} />
          <ParallaxPhoto src={audioRue} alt="Femme de profil marchant dans une rue piétonne avec les lunettes" className="m3" strength={36} />
          <ParallaxPhoto src={produit} alt="Lunettes VisionAssist posées sur un muret au soleil" className="m4" strength={18} />
          <ParallaxPhoto src={vibrationBranche} alt="Branche des lunettes avec témoin lumineux et ondes de vibration" className="m5" strength={24} />
          <Reveal className="lp-value v1"><strong>Autonomie</strong><span>Se déplacer sans dépendre du regard d'un autre.</span></Reveal>
          <Reveal className="lp-value v2" delay={0.1}><strong>Confiance</strong><span>Être prévenu avant l'obstacle, pas après.</span></Reveal>
          <Reveal className="lp-value v3" delay={0.2}><strong>Lien</strong><span>Un proche rassuré, sans surveillance intrusive.</span></Reveal>
        </div>
      </div>
    </section>
  );
}

/* ---------- 6. Confiance ---------- */
function Trust() {
  const roles = [
    { icon: Glasses, title: "Le porteur", text: "La lunette est son interface : vibrations et voix. Aucun compte, aucun écran." },
    { icon: Users, title: "Le proche", text: "Il rattache la lunette et suit position, alertes et historique." },
    { icon: ShieldCheck, title: "L'équipe VisionAssist", text: "Elle prépare les lunettes, supervise la plateforme et dépanne." },
  ];
  return (
    <section className="lp-trust" id="confiance">
      <div className="lp-container">
        <Reveal className="lp-head">
          <span className="lp-eyebrow">Une chaîne de confiance</span>
          <h2>Trois rôles reliés,<br />des données protégées.</h2>
        </Reveal>
        <div className="lp-chain">
          <svg className="lp-chain-line" viewBox="0 0 1000 40" preserveAspectRatio="none" aria-hidden="true">
            <path d="M0 20 C 250 -10, 750 50, 1000 20" />
          </svg>
          {roles.map(({ icon: Icon, title, text }, i) => (
            <Reveal key={title} className="lp-node" delay={i * 0.12}>
              <span className="lp-node-orb"><Icon size={24} aria-hidden="true" /></span>
              <h3>{title}</h3>
              <p>{text}</p>
            </Reveal>
          ))}
        </div>
        <ul className="lp-security">
          {SECURITY.map(({ icon: Icon, title, text }, i) => (
            <Reveal as="li" key={title} delay={i * 0.06}>
              <Icon size={18} aria-hidden="true" />
              <span><strong>{title}</strong>{text}</span>
            </Reveal>
          ))}
        </ul>
      </div>
    </section>
  );
}

/* ---------- 7. FAQ & contact ---------- */
function Closing() {
  const { user } = useAuth();
  const [sent, setSent] = useState(false);
  function submit(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const subject = encodeURIComponent(`[VisionAssist] ${fields.get("subject")}`);
    const body = encodeURIComponent(`${fields.get("message")}\n\n— ${fields.get("name")} (${fields.get("email")})`);
    // Ouvre la messagerie du visiteur : aucun message n'est stocké par la plateforme.
    window.location.href = `mailto:${CONTACT_EMAIL}?subject=${subject}&body=${body}`;
    setSent(true);
  }
  return (
    <section className="lp-closing" id="contact">
      <div className="lp-container lp-closing-layout">
        <div id="faq">
          <Reveal className="lp-head">
            <span className="lp-eyebrow">Questions fréquentes</span>
            <h2>Tout ce qu'il faut savoir.</h2>
          </Reveal>
          {QUESTIONS.map(([question, answer]) => (
            <details className="va-faq" key={question}>
              <summary>{question}<ChevronDown size={18} aria-hidden="true" /></summary>
              <p>{answer}</p>
            </details>
          ))}
        </div>
        <Reveal className="lp-contact-card">
          <span className="lp-eyebrow">Contact</span>
          <h2>Parlons de VisionAssist.</h2>
          <form className="va-form" onSubmit={submit}>
            <div className="va-field-row">
              <label>Nom<input name="name" required minLength={2} maxLength={100} autoComplete="name" /></label>
              <label>Email<input name="email" type="email" required autoComplete="email" /></label>
            </div>
            <label>Sujet<input name="subject" required maxLength={120} placeholder="Démonstration, partenariat…" /></label>
            <label>Message<textarea name="message" required minLength={10} maxLength={2000} rows={4} /></label>
            {!CONTACT_EMAIL && <p className="va-note"><Mail size={16} aria-hidden="true" /> L'adresse de l'équipe n'est pas encore configurée : l'envoi sera disponible prochainement.</p>}
            {sent && <p className="va-feedback success" role="status">Votre messagerie s'est ouverte avec le message prérempli.</p>}
            <button className="va-button large" disabled={!CONTACT_EMAIL}><Send size={17} aria-hidden="true" /> Envoyer le message</button>
          </form>
          <p className="lp-contact-alt">
            Vous accompagnez un proche ? <Link to={user ? homePath(user) : "/register"}>{user ? "Accéder à mon espace" : "Créer un compte proche"} <ArrowRight size={14} /></Link>
          </p>
        </Reveal>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="lp-footer">
      <div className="lp-container lp-footer-inner">
        <div>
          <Logo />
          <p>Prototype universitaire de lunette intelligente pour personnes malvoyantes, réalisé par une équipe de trois étudiants.</p>
        </div>
        <nav aria-label="Liens du pied de page">
          {LINKS.map(([label, href]) => <a key={href} href={href}>{label}</a>)}
          <Link to="/login">Connexion</Link>
        </nav>
      </div>
      <p className="lp-footer-copy lp-container">© {new Date().getFullYear()} VisionAssist. Tous droits réservés.</p>
    </footer>
  );
}

export default function Landing() {
  useEffect(() => { document.title = "VisionAssist · Voir le monde autrement"; }, []);
  return (
    <div className="lp">
      <a href="#contenu" className="skip-link">Aller au contenu</a>
      <Navbar />
      <main id="contenu">
        <Hero />
        <Exhibition />
        <IntelligentVision />
        <Mobility />
        <HumanImpact />
        <Trust />
        <Closing />
      </main>
      <Footer />
    </div>
  );
}
