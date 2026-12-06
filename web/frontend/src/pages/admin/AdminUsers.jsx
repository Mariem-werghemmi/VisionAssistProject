import { useState } from "react";
import { Search, ShieldCheck, UserRound, Users } from "lucide-react";
import { listAdminUsers } from "../../api/admin";
import { PageHeading } from "../../components/shell/AppShell";
import { Empty, Loader } from "../../components/ui";
import { initials } from "../../components/shell/AppShell";
import { dateLabel } from "../../components/dashboard/format";
import { AdminError, useAdminResource } from "./AdminLayout";

export default function AdminUsers() {
  const { data, error, loading, reload } = useAdminResource(listAdminUsers, [], 60000);
  const [role, setRole] = useState("all");
  const [query, setQuery] = useState("");
  const users = data ?? [];
  const q = query.trim().toLowerCase();
  const shown = users
    .filter((u) => role === "all" || u.role === role)
    .filter((u) => !q || u.full_name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q));
  const caregivers = users.filter((u) => u.role === "caregiver");
  const withDevices = caregivers.filter((u) => u.device_count > 0).length;

  return <>
    <PageHeading
      eyebrow="Comptes"
      title="Utilisateurs"
      description="Proches et administrateurs inscrits. Les personnes accompagnées n’ont pas de compte : elles sont rattachées aux lunettes."
    />
    <AdminError error={error} onRetry={reload} />

    <div className="ad-user-stats">
      <div><Users size={18} aria-hidden="true" /><strong>{users.length}</strong><span>comptes au total</span></div>
      <div><UserRound size={18} aria-hidden="true" /><strong>{caregivers.length}</strong><span>proches inscrits</span></div>
      <div><ShieldCheck size={18} aria-hidden="true" /><strong>{withDevices}</strong><span>proches avec des lunettes associées</span></div>
    </div>

    <div className="ad-toolbar">
      <div className="ad-segments" role="group" aria-label="Filtrer par rôle">
        {[["all", "Tous"], ["caregiver", "Proches"], ["admin", "Administrateurs"]].map(([value, label]) => (
          <button key={value} type="button" className={role === value ? "active" : ""} aria-pressed={role === value} onClick={() => setRole(value)}>{label}</button>
        ))}
      </div>
      <label className="ad-search">
        <Search size={16} aria-hidden="true" />
        <span className="va-sr-only">Rechercher un utilisateur</span>
        <input className="va-input" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Nom ou email…" />
      </label>
    </div>

    <section className="va-panel ad-table-panel">
      {loading && !data ? <Loader title="Chargement des comptes…" /> : shown.length ? (
        <div className="va-table-scroll">
          <table className="va-table">
            <thead><tr><th>Utilisateur</th><th>Rôle</th><th>Lunettes associées</th><th>Inscription</th></tr></thead>
            <tbody>
              {shown.map((u) => (
                <tr key={u.id}>
                  <td>
                    <span className="ad-user">
                      <span className={`ad-user-avatar ${u.role}`} aria-hidden="true">{initials(u.full_name)}</span>
                      <span><strong>{u.full_name}</strong><small className="ad-sub">{u.email}</small></span>
                    </span>
                  </td>
                  <td><span className={`va-pill ${u.role === "admin" ? "violet" : "info"}`}><i />{u.role === "admin" ? "Administrateur" : "Proche"}</span></td>
                  <td>{u.device_count ? <strong>{u.device_count}</strong> : <span className="ad-dim">Aucune</span>}</td>
                  <td>{dateLabel(u.created_at, { year: "numeric" })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <Empty icon={Users} title="Aucun utilisateur">Aucun compte ne correspond à ce filtre.</Empty>}
    </section>
  </>;
}
