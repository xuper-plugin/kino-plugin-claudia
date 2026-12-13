import test from "node:test";
import assert from "node:assert";
import { screen } from "../src/plugin.js";

test("screen returns a Scaffold", async () => {
  const n = await screen();
  assert.strictEqual(n.type, "Scaffold");
});
