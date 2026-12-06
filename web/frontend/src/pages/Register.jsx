import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { ArrowRight, Check, LoaderCircle } from "lucide-react";
import { registerRequest } from "../api/auth";
import { getErrorMessage } from "../api/client";
import AuthLayout from "../components/AuthLayout";
import { homePath } from "../context/roles";
import { useAuth } from "../hooks/useAuth";

function passwordChecks(password) {
  return [
    { ok: password.length >= 8, label: "8 caractères minimum" },
    { ok: new TextEncoder().encode(password).length <= 72, label: "72 octets maximum" },
  ];
}

export default function Register() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ full_name: "", email: "", password: "" });
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [accountCreated, setAccountCreated] = useState(false);
  const [connecting, setConnecting] = useState(false);

  if (user) return <Navigate to={homePath(user)} replace />;

  function update(field) {
    return (e) => setForm({ ...form, [field]: e.target.value });
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;
    setError("");
    setSubmitting(true);
    let created = accountCreated;
    try {
      if (!created) {
        await registerRequest(form);
        created = true;
        setAccountCreated(true);
      }
      setConnecting(true);
      const me = await login(form.email, form.password); // connexion directe après inscription
      navigate(homePath(me));
    } catch (err) {
      setError(created
        ? `Votre compte a été créé, mais la connexion a échoué. ${getErrorMessage(err)}`
        : getErrorMessage(err));
    } finally {
      setSubmitting(false);
      setConnecting(false);
    }
  }

  const locked = submitting || accountCreated;
  return (
    <AuthLayout eyebrow="Espace proche" title="Créer un compte" subtitle="Pour suivre et gérer les lunettes d'un proche malvoyant.">
      <ol className="au-steps" aria-label="Étapes">
        <li className={accountCreated ? "done" : "current"}><span>{accountCreated ? <Check size={13} /> : 1}</span>Votre compte</li>
        <li><span>2</span>Code des lunettes</li>
        <li><span>3</span>Suivi</li>
      </ol>
      <form className="va-form" onSubmit={handleSubmit} aria-busy={submitting}>
        <label>
          Nom complet
          <input autoComplete="name" disabled={locked} value={form.full_name} onChange={update("full_name")} minLength={2} maxLength={100} required placeholder="Prénom Nom" />
        </label>
        <label>
          Adresse email
          <input type="email" autoComplete="email" disabled={locked} value={form.email} onChange={update("email")} required placeholder="vous@exemple.com" />
        </label>
        <label>
          Mot de passe
          <input type="password" autoComplete="new-password" disabled={locked} value={form.password} onChange={update("password")} minLength={8} maxLength={72} required aria-describedby="au-password-rules" />
          <span id="au-password-rules" className="au-rules">
            {passwordChecks(form.password).map((check) => (
              <span key={check.label} className={check.ok && form.password ? "ok" : ""}><Check size={12} aria-hidden="true" />{check.label}</span>
            ))}
          </span>
        </label>
        {error && <p className="va-feedback error" role="alert">{error}</p>}
        <button type="submit" className="va-button large" disabled={submitting}>
          {submitting && <LoaderCircle size={18} className="va-spin" />}
          {submitting ? connecting ? "Connexion..." : "Création..." : accountCreated ? "Réessayer la connexion" : <>Créer mon compte <ArrowRight size={18} /></>}
        </button>
      </form>
      <p className="au-switch">
        Déjà un compte ? <Link to="/login">Se connecter</Link>
      </p>
    </AuthLayout>
  );
}
