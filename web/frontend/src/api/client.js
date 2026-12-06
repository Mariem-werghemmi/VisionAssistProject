
import axios from "axios";

export const TOKEN_KEY = "va_token";

// Adresse du backend : uniquement via VITE_API_URL (fichier .env), aucun port figé dans le code.
const API_URL = import.meta.env?.VITE_API_URL;
if (!API_URL) {
  console.error("VITE_API_URL n'est pas défini : copiez .env.example en .env (ex. VITE_API_URL=http://localhost:8002).");
}

const client = axios.create({
  baseURL: API_URL,
  timeout: 15000,
});

client.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  return config;
});

export function getErrorMessage(error) {
  const detail = error?.response?.data?.detail;

  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    return detail.map((d) => d.msg).join(" ; ");
  }

  if (["ECONNABORTED", "ETIMEDOUT"].includes(error?.code)) {
    return "Le serveur met trop de temps à répondre. Vérifiez que le backend et la base de données sont démarrés, puis réessayez.";
  }

  if (error?.code === "ERR_NETWORK") {
    return "Impossible de joindre l'API. Le backend est-il lancé ?";
  }

  return "Une erreur est survenue";
}

export default client;
