import test from "node:test";
import assert from "node:assert/strict";
import client, { getErrorMessage } from "../src/api/client.js";

test("API requests have a finite timeout and expose a useful error", () => {
  assert.equal(client.defaults.timeout, 15000);
  assert.match(getErrorMessage({ code: "ECONNABORTED" }), /base de données/);
  assert.match(getErrorMessage({ code: "ETIMEDOUT" }), /trop de temps/);
  assert.equal(getErrorMessage({ response: { data: { detail: "PostgreSQL indisponible" } } }), "PostgreSQL indisponible");
});
