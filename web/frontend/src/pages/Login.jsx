import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { ArrowRight, Eye, EyeOff, LoaderCircle } from "lucide-react";
import { getErrorMessage } from "../api/client";
import AuthLayout from "../components/AuthLayout";
import { homePath } from "../context/roles";
import { useAuth } from "../hooks/useAuth";

export default function Login() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  if (user) return <Navigate to={homePath(user)} replace />;

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const me = await login(email, password);
      navigate(homePath(me));
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout eyebrow="Bon retour" title="Connexion" subtitle="Accédez à votre espace VisionAssist.">
      <form className="va-form" onSubmit={handleSubmit} aria-busy={submitting}>
        <label>
          Adresse email
          <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required placeholder="vous@exemple.com" />
        </label>
        <label>
          Mot de passe
          <span className="au-password">
            <input
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <button type="button" className="au-reveal" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"} aria-pressed={showPassword}>
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </span>
        </label>
        {error && <p className="va-feedback error" role="alert">{error}</p>}
        <button type="submit" className="va-button large" disabled={submitting}>
          {submitting ? <><LoaderCircle size={18} className="va-spin" /> Connexion…</> : <>Se connecter <ArrowRight size={18} /></>}
        </button>
      </form>
      <p className="au-switch">
        Pas encore de compte ? <Link to="/register">Créer un compte</Link>
      </p>
      <p className="au-help">Mot de passe oublié ? La réinitialisation en ligne n'est pas encore disponible : contactez l'équipe VisionAssist.</p>
    </AuthLayout>
  );
}
