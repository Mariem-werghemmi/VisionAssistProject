import { Link } from "react-router-dom";
import { BatteryCharging, ChevronDown, CircleHelp, Glasses, LifeBuoy, Satellite, ShieldCheck, Sparkles, Wifi } from "lucide-react";
import { PageHeading } from "../../components/shell/AppShell";
import { Panel } from "../../components/ui";

const FAQ = [
  ["Comment associer les lunettes ?", "Dans « Mes lunettes », saisissez le code de jumelage remis par votre fournisseur, le nom de votre proche et celui du dispositif. Une association réussie ne confirme pas encore que les lunettes sont en ligne."],
  ["Pourquoi la position ne s’affiche-t-elle pas ?", "La carte utilise uniquement les coordonnées transmises par les lunettes. Vérifiez que le dispositif est allumé, dispose d’une connexion réseau et peut recevoir un signal GPS. Sans transmission, aucune position n’est estimée."],
  ["Que signifie « Données anciennes » ?", "Aucune transmission n’a été reçue depuis plus de 2 minutes. La dernière position GPS est signalée comme ancienne après 5 minutes. Les valeurs restent celles de la dernière transmission reçue."],
  ["Comment fonctionnent les zones de sécurité ?", "Définissez un centre et un rayon dans la section « Zone de sécurité » de « Mes lunettes ». Chaque nouvelle position reçue est comparée à ce périmètre. Une sortie génère une alerte visible dans les notifications de l’application. Aucune notification par SMS ou email n’est envoyée."],
  ["Pourquoi l’état de la caméra ou des capteurs n’est-il pas affiché ?", "Les lunettes ne transmettent pas encore l’état de ces modules à la plateforme. Plutôt que d’afficher une valeur inventée, l’interface indique « État non transmis »."],
  ["Puis-je consulter une adresse ou des lieux fréquents ?", "Pour le moment, seules les coordonnées GPS reçues sont affichées. La recherche d’adresse et l’identification des lieux fréquents ne sont pas encore intégrées."],
  ["Qui contacter en cas de problème ?", "Pour un code invalide, une panne des lunettes ou une difficulté de connexion persistante, contactez le fournisseur ou l’équipe qui vous a remis le dispositif, en indiquant son numéro de série."],
];

const CHECKS = [
  { icon: BatteryCharging, title: "Les lunettes sont chargées", text: "Une batterie vide interrompt toutes les transmissions." },
  { icon: Wifi, title: "Une connexion réseau est disponible", text: "Sans réseau, les vibrations restent actives mais rien n’est transmis." },
  { icon: Satellite, title: "Le ciel est dégagé", text: "Le GPS fonctionne mal à l’intérieur des bâtiments." },
  { icon: Glasses, title: "Les lunettes sont bien associées", text: "Vérifiez le numéro de série dans « Mes lunettes »." },
];

export default function Help() {
  return <>
    <PageHeading eyebrow="Assistance & dépannage" title="Aide & accompagnement" description="Les étapes essentielles pour accompagner votre proche avec VisionAssist." />
    <div className="va-help-grid">
      <Panel title="Questions fréquentes" icon={CircleHelp}>
        {FAQ.map(([title, answer]) => (
          <details className="va-faq" key={title}>
            <summary>{title}<ChevronDown size={17} aria-hidden="true" /></summary>
            <p>{answer}</p>
          </details>
        ))}
      </Panel>
      <aside className="cg-stack">
        <Panel title="Dépannage rapide" icon={LifeBuoy} subtitle="Aucune donnée reçue ? Vérifiez dans cet ordre.">
          <ol className="cg-checklist">
            {CHECKS.map(({ icon: Icon, title, text }, index) => (
              <li key={title}>
                <span><Icon size={17} aria-hidden="true" /><b>{index + 1}</b></span>
                <div><strong>{title}</strong><p>{text}</p></div>
              </li>
            ))}
          </ol>
          <Link className="va-button secondary cg-gap-top" to="/app/devices"><Glasses size={17} aria-hidden="true" /> Vérifier mes lunettes</Link>
        </Panel>
        <Panel className="cg-help-note">
          <ShieldCheck size={28} aria-hidden="true" />
          <h2>Des informations pour mieux accompagner.</h2>
          <p>VisionAssist vous aide à suivre les transmissions des lunettes. Une absence de données ne permet pas de connaître la situation actuelle de votre proche.</p>
        </Panel>
        <Panel title="Pour aller plus loin" icon={Sparkles}>
          <p className="va-section-description">Lieux favoris, adresses des positions et notifications hors de l’application pourront compléter le suivi lors d’une prochaine étape.</p>
        </Panel>
      </aside>
    </div>
  </>;
}
