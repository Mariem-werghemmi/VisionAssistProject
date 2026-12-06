import test from "node:test";
import assert from "node:assert/strict";
import { connectionState, currentAlerts } from "../src/components/dashboard/format.js";

const now = Date.parse("2026-01-01T12:00:00Z");
const fresh = { id: 1, status: "connected", is_active: true, battery_level: 75, last_seen: new Date(now - 30000).toISOString() };
const point = { latitude: 36.8, longitude: 10.18, recorded_at: new Date(now - 30000).toISOString() };

test("pairing without telemetry never reports a connection", () => {
  assert.equal(connectionState(null, now).label, "À associer");
  assert.equal(connectionState({ ...fresh, status: "offline", last_seen: null }, now).label, "En attente");
});

test("only fresh transmissions can show connected; API errors invalidate that state", () => {
  assert.equal(connectionState(fresh, now).label, "Connectées");
  assert.equal(connectionState(fresh, now + 120000).label, "Données anciennes");
  assert.equal(connectionState(fresh, now, true).label, "État non vérifié");
  assert.equal(connectionState({ ...fresh, is_active: false }, now).label, "Désactivées");
  assert.equal(connectionState({ ...fresh, status: "error" }, now).label, "Erreur technique");
});

test("unknown battery and absent GPS do not produce invented readings", () => {
  assert.deepEqual(currentAlerts({ ...fresh, battery_level: null }, null, now, false).map((a) => a.id), ["gps"]);
  assert.deepEqual(currentAlerts(fresh, point, now, false), []);
  assert.ok(currentAlerts({ ...fresh, battery_level: 0 }, point, now, false).some((a) => a.id === "battery"));
});

test("stale GPS and positions outside the actual saved zone generate attention", () => {
  const zone = { name: "Maison", latitude: 36.8, longitude: 10.18, radius_m: 500 };
  assert.deepEqual(currentAlerts(fresh, point, now, false, zone), []);
  assert.ok(currentAlerts(fresh, { ...point, latitude: 36.9 }, now, false, zone).some((a) => a.id === "zone"));
  assert.ok(currentAlerts(fresh, point, now + 300000, false).some((a) => a.id === "gps"));
  const waiting = { ...fresh, claimed_at: new Date(now - 360000).toISOString() };
  assert.equal(currentAlerts(waiting, null, now, false).find((a) => a.id === "gps").tone, "warning");
});
