
import client from "./client";

// FastAPI attend un formulaire : username contient l'email.
export async function loginRequest(email, password) {
  const body = new URLSearchParams({
    username: email,
    password,
  });

  const { data } = await client.post("/auth/login", body);
  return data;
}

export async function registerRequest(payload) {
  const { data } = await client.post("/auth/register", payload);
  return data;
}

export async function meRequest() {
  const { data } = await client.get("/auth/me");
  return data;
}

export async function updateMeRequest(payload) {
  const { data } = await client.patch("/auth/me", payload);
  return data;
}
