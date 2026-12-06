import { useCallback, useEffect, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { Activity, Cpu, Gauge, Glasses, RefreshCw, Settings2, ShieldCheck, Users, WifiOff } from "lucide-react";
import { useAuth } from "../../hooks/useAuth";
import { getErrorMessage } from "../../api/client";
import AppShell from "../../components/shell/AppShell";
import "../../styles/admin.css";

const TITLES = {
  "": "Centre d’opérations",
  devices: "Flotte de lunettes",
  users: "Utilisateurs",
  activity: "Journal de la plateforme",
  settings: "Paramètres du compte",
};

/** Charge une ressource admin, avec actualisation périodique et gestion de session expirée. */
export function useAdminResource(loader, deps = [], interval = 30000) {
  const { logout } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => setRevision((value) => value + 1), []);
  useEffect(() => {
    const controller = new AbortController();
    let timer;
    async function run() {
      try {
        const result = await loader(controller.signal);
        if (controller.signal.aborted) return;
        setData(result);
        setError("");
      } catch (err) {
        if (controller.signal.aborted) return;
        if (err?.response?.status === 401) logout();
        else setError(getErrorMessage(err));
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
          timer = window.setTimeout(run, interval);
        }
      }
    }
    run();
    return () => { controller.abort(); window.clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revision, logout, interval, ...deps]);
  return { data, error, loading, reload };
}

export function AdminError({ error, onRetry }) {
  if (!error) return null;
  return (
    <div className="va-api-error" role="alert">
      <WifiOff size={20} aria-hidden="true" />
      <div><strong>Les données n’ont pas pu être chargées.</strong><p>{error}</p></div>
      <button className="va-text-button" onClick={onRetry}>Réessayer <RefreshCw size={15} aria-hidden="true" /></button>
    </div>
  );
}

export default function AdminLayout() {
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
  const section = pathname.replace(/^\/admin\/?/, "").split("/")[0];
  const nav = [
    { to: "/admin", label: "Centre d’opérations", icon: Gauge, end: true },
    { to: "/admin/devices", label: "Flotte de lunettes", icon: Glasses },
    { to: "/admin/users", label: "Utilisateurs", icon: Users },
    { to: "/admin/activity", label: "Journal & alertes", icon: Activity },
    { to: "/admin/settings", label: "Paramètres", icon: Settings2 },
  ];
  return (
    <AppShell
      role="admin"
      nav={nav}
      workspace={{ label: "Espace administrateur", sub: "Supervision de la plateforme", navLabel: "PILOTAGE", icon: Cpu, roleLabel: "Administrateur" }}
      title={TITLES[section] ?? "Centre d’opérations"}
      user={user}
      onLogout={logout}
      settingsLink="/admin/settings"
      footer={<>
        <span><ShieldCheck size={14} aria-hidden="true" /> Accès réservé à l’équipe VisionAssist.</span>
        <span>Données réelles de la plateforme · actualisation toutes les 30 s</span>
      </>}
    >
      <Outlet />
    </AppShell>
  );
}
