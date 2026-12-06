// Page d'accueil de chaque rôle après connexion.
export function homePath(user) {
  return user?.role === "admin" ? "/admin" : "/app";
}
