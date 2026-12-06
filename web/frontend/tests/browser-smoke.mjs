// Browser-only QA fixtures. No records are written to the application's backend.
// Run against an existing Vite server: node tests/browser-smoke.mjs
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";

const origin = process.env.QA_ORIGIN ?? "http://127.0.0.1:15173";
const authOnly = process.env.QA_AUTH_ONLY === "1";
const browserPath = process.env.QA_BROWSER ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const profile = await mkdtemp(join(tmpdir(), "visionassist-browser-qa-"));
const output = resolve(".qa");
await mkdir(output, { recursive: true });
const chrome = spawn(browserPath, ["--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check", "--remote-debugging-port=19223", `--user-data-dir=${profile}`, "about:blank"], { windowsHide: true, stdio: "ignore" });
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
let socket;
let browserError;
chrome.on("error", (error) => { browserError = error; });
const pending = new Map();
const handlers = new Map();
let serial = 0;
const runtimeErrors = [];
const stamp = () => new Date().toISOString();
let device = null;
let points = [];
let zone = null;
let events = [];
let apiDown = false;
let apiUnauthorized = false;
let registrationMode = "timeout";
let registrationCount = 0;
let pausedRegistration;
let loginFails = true;
let account = { id: 1, full_name: "Camille Test", email: "qa@example.com", role: "caregiver" };

function send(method, params = {}) {
  const id = ++serial;
  return new Promise((resolveRequest, rejectRequest) => {
    const timer = setTimeout(() => { pending.delete(id); rejectRequest(new Error(`CDP timeout: ${method}`)); }, 10000);
    pending.set(id, { resolve: (value) => { clearTimeout(timer); resolveRequest(value); }, reject: (error) => { clearTimeout(timer); rejectRequest(error); } });
    socket.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate(expression) {
  const result = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text + ": " + result.exceptionDetails.exception?.description);
  return result.result.value;
}

async function until(expression, message, timeout = 12000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await evaluate(`Boolean(${expression})`)) return;
    await sleep(150);
  }
  throw new Error(`UI timeout: ${message}`);
}

async function clickText(text, selector = "button") {
  await evaluate(`(() => { const element = [...document.querySelectorAll(${JSON.stringify(selector)})].find((item) => item.textContent.includes(${JSON.stringify(text)})); if (!element) throw new Error('Element absent: ' + ${JSON.stringify(text)}); element.click(); })()`);
}

async function setInput(selector, value) {
  await evaluate(`(() => { const input = document.querySelector(${JSON.stringify(selector)}); if (!input) throw new Error('Input absent'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(value)}); input.dispatchEvent(new Event('input', { bubbles: true })); })()`);
}

async function screenshot(name) {
  const shot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
  await writeFile(join(output, name + ".png"), Buffer.from(shot.data, "base64"));
}

async function navigate(path) {
  await send("Page.navigate", { url: origin + path });
  await until("document.querySelector('.va-app') && !document.querySelector('.va-initial-loading')", path);
}

try {
  let target;
  for (let attempt = 0; attempt < 50; attempt++) {
    if (browserError) throw browserError;
    try {
      const response = await fetch("http://127.0.0.1:19223/json/new?about:blank", { method: "PUT" });
      target = await response.json();
      break;
    } catch { await sleep(100); }
  }
  assert.ok(target?.webSocketDebuggerUrl, "Headless Chrome did not start");
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((done, reject) => { socket.onopen = done; socket.onerror = reject; });
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) {
      const callback = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) callback?.reject(new Error(message.error.message));
      else callback?.resolve(message.result);
    } else handlers.get(message.method)?.(message.params);
  };
  handlers.set("Runtime.exceptionThrown", (params) => runtimeErrors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text));
  handlers.set("Fetch.requestPaused", async ({ requestId, request }) => {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/auth/") && !url.pathname.startsWith("/devices")) {
      await send("Fetch.continueRequest", { requestId });
      return;
    }
    let status = 200;
    let body = null;
    if (request.method === "OPTIONS") {
      body = {};
    } else if (apiUnauthorized && url.pathname.startsWith("/devices")) {
      status = 401; body = { detail: "Session expirée pour le test navigateur" };
    } else if (apiDown && url.pathname.startsWith("/devices")) {
      status = 503; body = { detail: "API indisponible pour le test navigateur" };
    } else if (url.pathname === "/auth/register") {
      registrationCount++;
      if (registrationMode === "timeout") {
        pausedRegistration = requestId;
        return;
      }
      status = 201;
      body = account;
    } else if (url.pathname === "/auth/login") {
      if (loginFails) { status = 503; body = { detail: "Connexion indisponible : scénario de test" }; }
      else body = { access_token: "browser-qa-fixture-token", token_type: "bearer" };
    } else if (url.pathname === "/auth/me") {
      if (request.method === "PATCH") {
        const payload = JSON.parse(request.postData);
        if (payload.email !== account.email && payload.current_password !== "Browser-test-123") {
          status = 403;
          body = { detail: "Mot de passe actuel incorrect : scénario de test" };
        } else {
          account = { ...account, full_name: payload.full_name, email: payload.email };
          body = account;
        }
      } else body = account;
    } else if (url.pathname === "/devices/claim") {
      const payload = JSON.parse(request.postData);
      if (payload.pairing_code !== "QA-VALID-CODE") { status = 409; body = { detail: "Code invalide : scénario de test" }; }
      else {
        device = { id: 1, serial_number: "QA-HARDWARE-ONLY", name: payload.name, wearer_name: payload.wearer_name, is_active: true, status: "offline", battery_level: null, last_seen: null, claimed_at: stamp() };
        events = [{ id: 1, kind: "paired", severity: "info", message: "Association de test", created_at: stamp() }];
        body = device;
      }
    } else if (url.pathname === "/devices") body = device ? [device] : [];
    else if (url.pathname.endsWith("/positions")) body = points;
    else if (url.pathname.endsWith("/events")) body = events;
    else if (url.pathname.endsWith("/safety-zone")) {
      if (request.method === "PUT") zone = JSON.parse(request.postData);
      if (request.method === "DELETE") { zone = null; status = 204; }
      body = zone;
    } else if (request.method === "PATCH") { Object.assign(device, JSON.parse(request.postData)); body = device; }
    else { status = 404; body = { detail: "Fixture introuvable" }; }
    await send("Fetch.fulfillRequest", {
      requestId, responseCode: status,
      responseHeaders: [
        { name: "Content-Type", value: "application/json" },
        { name: "Access-Control-Allow-Origin", value: "*" },
        { name: "Access-Control-Allow-Headers", value: "Authorization, Content-Type" },
        { name: "Access-Control-Allow-Methods", value: "GET, POST, PATCH, PUT, DELETE, OPTIONS" },
      ], body: Buffer.from(status === 204 ? "" : JSON.stringify(body)).toString("base64"),
    });
  });
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Fetch.enable", { patterns: [{ urlPattern: "*" }] });
  await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
  await send("Page.navigate", { url: origin + "/register" });
  await until("document.querySelector('input[autocomplete=name]')", "registration form");
  await setInput('input[autocomplete="name"]', "Camille Test");
  await setInput('input[type="email"]', "qa@example.com");
  await setInput('input[type="password"]', "Browser-test-123");
  await clickText("Créer mon compte");
  await until("document.querySelector('button[type=submit]').disabled", "registration pending");
  await until("document.querySelector('[role=alert]')?.innerText.includes('trop de temps')", "registration timeout is actionable", 20000);
  assert.equal(await evaluate("document.querySelector('button[type=submit]').disabled"), false);
  assert.equal(registrationCount, 1);
  await send("Fetch.failRequest", { requestId: pausedRegistration, errorReason: "Aborted" }).catch(() => {});
  registrationMode = "success";
  await clickText("Créer mon compte");
  await until("document.querySelector('[role=alert]')?.innerText.includes('Votre compte a été créé')", "partial registration success");
  assert.equal(registrationCount, 2);
  assert.ok(await evaluate("document.querySelector('button[type=submit]').innerText.includes('Réessayer la connexion')"));
  loginFails = false;
  await clickText("Réessayer la connexion");
  await until("location.pathname === '/app' && document.querySelector('.va-app')", "retry logs in without duplicate registration");
  assert.equal(registrationCount, 2);
  console.log("Auth browser QA passed: 15-second request timeout restores the button, partial registration success is explicit, retry logs in without recreating the account. API fixtures only.");
  if (!authOnly) {
  await navigate("/app");
  await until("document.querySelector('.leaflet-container')", "map loads");
  assert.ok(await evaluate("document.body.innerText.includes('À associer')"));
  assert.equal(await evaluate("document.querySelectorAll('.va-person-marker').length"), 0);
  assert.equal(await evaluate("[...document.querySelectorAll('button')].filter(b => /Associer.*lunettes/.test(b.textContent)).length"), 1);
  await navigate("/app/settings");
  assert.ok(await evaluate("document.querySelector('.va-account-settings') !== null"));
  assert.equal(await evaluate("document.querySelector('.va-device-selector')"), null);
  assert.equal(await evaluate("[...document.querySelectorAll('button')].filter(b => /Associer.*lunettes/.test(b.textContent)).length"), 0);
  await setInput('.va-account-settings input[name="full_name"]', "Camille Compte Test");
  await clickText("Enregistrer les modifications");
  await until("document.querySelector('.va-account strong').textContent.includes('Camille Compte Test')", "account name updates header");
  await setInput('.va-account-settings input[name="email"]', "updated-qa@example.com");
  await until("document.querySelector('input[name=current_password]')", "email change password confirmation");
  await setInput('input[name="current_password"]', "incorrect-test-password");
  await clickText("Enregistrer les modifications");
  await until("document.querySelector('.va-account-settings [role=alert]')", "account update failure is visible");
  assert.equal(account.email, "qa@example.com");
  await setInput('input[name="current_password"]', "Browser-test-123");
  await clickText("Enregistrer les modifications");
  await until("document.querySelector('.va-account-settings [role=status]')", "account settings saved");
  assert.equal(account.email, "updated-qa@example.com");
  await navigate("/app/profile");
  await until("location.pathname === '/app/settings'", "legacy profile redirects to account settings");
  await navigate("/app");
  await screenshot("dashboard-empty-desktop");
  await clickText("Associer des lunettes");
  await until("document.querySelector('dialog[open]')", "pairing dialog");
  await setInput('dialog input[name="pairing_code"]', "INVALID-TEST");
  await setInput('dialog input[name="wearer_name"]', "Porteur Test");
  await setInput('dialog input[name="name"]', "Lunettes Test");
  await clickText("Associer les lunettes", "dialog button");
  await until("document.querySelector('dialog [role=alert]')", "invalid pairing feedback");
  await setInput('dialog input[name="pairing_code"]', "QA-VALID-CODE");
  await clickText("Associer les lunettes", "dialog button");
  await until("!document.querySelector('dialog') && document.querySelector('.va-device-name')", "successful pairing");
  assert.equal(await evaluate("[...document.querySelectorAll('button')].filter(b => /Associer.*lunettes/.test(b.textContent)).length"), 1);
  assert.ok(await evaluate("document.querySelector('.va-device-name').innerText.includes('En attente')"));
  assert.equal(await evaluate("document.querySelectorAll('.va-person-marker').length"), 0);
  device.status = "connected";
  device.last_seen = stamp();
  device.battery_level = 18;
  points = [
    { id: 1, latitude: 36.8065, longitude: 10.1815, accuracy_m: 8, recorded_at: stamp() },
    { id: 2, latitude: 36.808, longitude: 10.184, accuracy_m: 7, recorded_at: stamp() },
  ];
  await clickText("Actualiser");
  await until("document.querySelector('.va-person-marker')", "real position fixture marker");
  assert.ok(await evaluate("document.querySelector('.va-device-name').innerText.includes('Connectées')"));
  await screenshot("dashboard-connected-desktop");
  await navigate("/app/location");
  assert.equal(await evaluate("document.querySelectorAll('tbody tr').length"), 2);
  await clickText("Afficher le trajet");
  await until("document.querySelector('.leaflet-overlay-pane path')", "history polyline");
  await navigate("/app/devices");
  assert.equal(await evaluate("[...document.querySelectorAll('button')].filter(b => /Associer.*lunettes/.test(b.textContent)).length"), 1);
  await setInput('#va-device-profile input[name="wearer_name"]', "Profil Modifié Test");
  await clickText("Enregistrer le profil");
  await until("document.querySelector('.va-profile-intro').innerText.includes('Profil Modifié Test')", "profile save");
  await setInput('#va-device-zone input[name="name"]', "Maison Test");
  await clickText("Utiliser la dernière position");
  await clickText("Enregistrer la zone");
  await until("document.querySelector('button') && document.body.innerText.includes('Supprimer')", "zone saved");
  assert.equal(zone.latitude, points.at(-1).latitude);
  await navigate("/app/alerts");
  assert.ok(await evaluate("document.body.innerText.includes('Batterie faible')"));
  await navigate("/app/help");
  await clickText("Comment associer", "summary");
  assert.ok(await evaluate("document.querySelector('details[open]') !== null"));
  await navigate("/app/devices");
  await navigate("/app");
  apiDown = true;
  await clickText("Actualiser");
  await until("document.querySelector('.va-api-error')", "API failure banner");
  assert.ok(await evaluate("document.querySelector('.va-device-name').innerText.includes('État non vérifié')"));
  apiDown = false;
  await clickText("Réessayer");
  await until("!document.querySelector('.va-api-error')", "API recovery");
  for (const width of [390, 768, 1024, 1440]) {
    await send("Emulation.setDeviceMetricsOverride", { width, height: 1000, deviceScaleFactor: 1, mobile: width < 600 });
    await sleep(200);
    const overflow = await evaluate("({ width: window.innerWidth, content: document.documentElement.scrollWidth })");
    assert.ok(overflow.content <= overflow.width, `Horizontal overflow at ${width}: ${JSON.stringify(overflow)}`);
    if (width === 390) {
      await screenshot("dashboard-mobile");
      await evaluate("document.querySelector('[aria-label=\"Ouvrir le menu\"]').click()");
      assert.ok(await evaluate("document.querySelector('.va-sidebar.open') !== null"));
      await clickText("Notifications", ".va-sidebar nav a");
      await until("document.querySelector('.va-notifications-layout')", "mobile navigation");
      assert.equal(await evaluate("document.querySelector('.va-sidebar.open')"), null);
      for (const path of ["/app/location", "/app/settings", "/app/devices", "/app/alerts", "/app/help"]) {
        await navigate(path);
        assert.ok(await evaluate("document.documentElement.scrollWidth <= window.innerWidth"), `Mobile overflow: ${path}`);
      }
      await navigate("/app");
    }
  }
  apiUnauthorized = true;
  await clickText("Actualiser");
  await until("location.pathname === '/login'", "expired session redirects to login");
  assert.equal(await evaluate("localStorage.getItem('va_token')"), null);
  }
  assert.deepEqual(runtimeErrors, []);
  if (!authOnly) {
    console.log("Browser QA passed: one pairing action on overview/devices, account settings persistence and email confirmation, legacy redirect, telemetry, GPS history, relocated wearer profile and safety zone, alerts, help, API recovery, session expiry, all mobile views, widths 390/768/1024/1440. API fixtures only; no development database writes.");
    console.log(`Screenshots: ${output}`);
  }
} catch (error) {
  if (socket?.readyState === WebSocket.OPEN) {
    console.error(await evaluate("({ url: location.href, text: document.body.innerText.slice(0, 3000) })"));
    console.error("Runtime errors:", runtimeErrors);
    await screenshot("failure");
  }
  throw error;
} finally {
  if (socket?.readyState === WebSocket.OPEN) {
    try { await send("Browser.close"); } catch { /* Chrome may close before replying. */ }
    socket.close();
  }
  chrome.kill();
}
