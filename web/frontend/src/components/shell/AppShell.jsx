import { useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { motion } from "motion/react";
import { Bell, ChevronRight, ChevronsLeft, CircleHelp, LogOut, Menu, Settings2 } from "lucide-react";
import { Logo } from "../ui";
import ThemeToggle from "../ThemeToggle";
import "../../styles/shell.css";

const COLLAPSE_KEY = "va_sidebar_collapsed";

export function initials(name = "") {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
}

/**
 * Ossature des espaces connectés (proche, administrateur).
 * Chaque rôle fournit sa navigation, son libellé d'espace et sa couleur d'accent.
 */
export default function AppShell({
  role, nav, workspace, title, user, onLogout, notifications, helpLink, settingsLink, footer, children,
}) {
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSE_KEY) === "1");
  const sidebar = useRef(null);
  const WorkspaceIcon = workspace.icon;

  useEffect(() => { localStorage.setItem(COLLAPSE_KEY, collapsed ? "1" : "0"); }, [collapsed]);
  useEffect(() => { document.title = `${title} · VisionAssist`; }, [title]);

  // Tiroir mobile : focus piégé, Échap pour fermer, défilement de la page bloqué.
  useEffect(() => {
    if (!mobileOpen) return undefined;
    const previous = document.activeElement;
    const controls = [...sidebar.current.querySelectorAll("a, button")];
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    controls[0]?.focus();
    function onKey(event) {
      if (event.key === "Escape") setMobileOpen(false);
      if (event.key !== "Tab") return;
      if (event.shiftKey && document.activeElement === controls[0]) {
        event.preventDefault();
        controls.at(-1)?.focus();
      } else if (!event.shiftKey && document.activeElement === controls.at(-1)) {
        event.preventDefault();
        controls[0]?.focus();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKey);
      previous?.focus();
    };
  }, [mobileOpen]);

  const close = () => setMobileOpen(false);
  const notificationCount = notifications?.count ?? 0;

  return (
    <div className={`va-app role-${role} ${collapsed ? "collapsed" : ""}`}>
      <a className="skip-link" href="#va-main">Aller au contenu</a>
      {mobileOpen && <button className="va-sidebar-backdrop" aria-label="Fermer le menu" onClick={close} />}

      <aside ref={sidebar} className={`va-sidebar va-on-dark ${mobileOpen ? "open" : ""}`}>
        <div className="va-sidebar-top">
          <Link to="/" className="va-sidebar-brand" aria-label="VisionAssist, accueil" title="VisionAssist">
            <Logo compact={collapsed} tagline="Plus proches, plus sereins." />
          </Link>
          <button
            type="button"
            className="va-icon-button va-collapse"
            onClick={() => setCollapsed(!collapsed)}
            aria-label={collapsed ? "Déplier la barre latérale" : "Replier la barre latérale"}
            aria-pressed={collapsed}
          >
            <ChevronsLeft size={18} />
          </button>
        </div>

        <div className="va-workspace-label" title={workspace.label}>
          <span className="va-workspace-mark"><WorkspaceIcon size={18} aria-hidden="true" /></span>
          <div><strong>{workspace.label}</strong><small>{workspace.sub}</small></div>
        </div>

        <span className="va-nav-label">{workspace.navLabel}</span>
        <nav aria-label={`Navigation de l’${workspace.label.toLowerCase()}`}>
          {nav.map(({ to, label, icon: Icon, end, badge }) => (
            <NavLink key={to} to={to} end={end} onClick={close} title={collapsed ? label : undefined}>
              <span className="va-nav-glow" aria-hidden="true" />
              <Icon size={19} aria-hidden="true" />
              <span className="va-nav-text">{label}</span>
              {badge > 0 && <span className="va-nav-count">{badge}</span>}
            </NavLink>
          ))}
        </nav>

        <div className="va-sidebar-bottom">
          {helpLink && (
            <NavLink to={helpLink} className="va-help-link" onClick={close} title={collapsed ? "Aide & accompagnement" : undefined}>
              <CircleHelp size={19} aria-hidden="true" /><span className="va-nav-text">Aide & accompagnement</span><ChevronRight size={15} aria-hidden="true" />
            </NavLink>
          )}
          <div className="va-sidebar-user">
            <span className="va-avatar" aria-hidden="true">{initials(user.full_name)}</span>
            <div className="va-nav-text"><strong>{user.full_name}</strong><small>{user.email}</small></div>
          </div>
          <button className="va-logout" onClick={onLogout} title={collapsed ? "Se déconnecter" : undefined}>
            <LogOut size={18} aria-hidden="true" /><span className="va-nav-text">Se déconnecter</span>
          </button>
        </div>
      </aside>

      <div className="va-workspace">
        <header className="va-topbar">
          <div className="va-breadcrumb">
            <button className="va-icon-button va-menu-toggle" aria-label="Ouvrir le menu" aria-expanded={mobileOpen} onClick={() => setMobileOpen(!mobileOpen)}>
              <Menu size={21} />
            </button>
            <span className="va-breadcrumb-root">{workspace.label}</span>
            <ChevronRight size={14} className="va-breadcrumb-sep" aria-hidden="true" />
            <strong>{title}</strong>
          </div>
          <div className="va-topbar-actions">
            <ThemeToggle />
            {notifications && (
              <Link
                to={notifications.to}
                className="va-icon-button va-notification-button"
                aria-label={`Notifications, ${notificationCount} point${notificationCount > 1 ? "s" : ""} à vérifier`}
              >
                <Bell size={19} />
                {notificationCount > 0 && <i>{notificationCount}</i>}
              </Link>
            )}
            {settingsLink && (
              <Link to={settingsLink} className="va-icon-button" aria-label="Paramètres du compte"><Settings2 size={19} /></Link>
            )}
            <span className="va-topbar-divider" aria-hidden="true" />
            <div className="va-account">
              <span className="va-avatar" aria-hidden="true">{initials(user.full_name)}</span>
              <div><strong>{user.full_name}</strong><small>{workspace.roleLabel}</small></div>
            </div>
          </div>
        </header>

        <main id="va-main" className="va-main" tabIndex={-1}>
          <motion.div
            key={location.pathname}
            className="va-page"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          >
            {children}
          </motion.div>
          {footer && <footer className="va-footer">{footer}</footer>}
        </main>
      </div>
    </div>
  );
}

export function PageHeading({ eyebrow, title, description, actions }) {
  return (
    <div className="va-page-heading">
      <div>
        {eyebrow && <span className="va-overline">{eyebrow}</span>}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="va-page-actions">{actions}</div>}
    </div>
  );
}
