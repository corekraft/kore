import assert from "node:assert/strict";
import { test } from "node:test";
import { readFlags } from "../src/flags.js";

const FLAG = "golden-path-example-banner";

function answering(body, { status = 200 } = {}) {
  return async () => ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => JSON.parse(body),
  });
}

function unreachable() {
  return async () => {
    throw new TypeError("fetch failed");
  };
}

test("an unreachable endpoint reads every flag as off", async () => {
  const flags = await readFlags({ fetch: unreachable() });
  assert.equal(flags.isOn(FLAG), false);
});

test("an answer with a status outside 2xx reads every flag as off", async () => {
  const flags = await readFlags({
    fetch: answering(`{"${FLAG}": true}`, { status: 500 }),
  });
  assert.equal(flags.isOn(FLAG), false);
});

test("an answer that is not JSON reads every flag as off", async () => {
  const flags = await readFlags({
    fetch: async () => ({
      ok: true,
      status: 200,
      json: async () => {
        throw new SyntaxError("Unexpected token <");
      },
    }),
  });
  assert.equal(flags.isOn(FLAG), false);
});

test("an answer that is JSON but not an object reads every flag as off", async () => {
  for (const body of [`["${FLAG}"]`, "null", "true", '"banner"', "7"]) {
    const flags = await readFlags({ fetch: answering(body) });
    assert.equal(flags.isOn(FLAG), false, `answer ${body}`);
  }
});

test("a flag the answer sets to anything but JSON true reads as off", async () => {
  const flags = await readFlags({
    fetch: answering(
      `{"${FLAG}": false, "golden-path-example-text": "true", "golden-path-example-count": 1}`,
    ),
  });
  assert.equal(flags.isOn(FLAG), false);
  assert.equal(flags.isOn("golden-path-example-text"), false);
  assert.equal(flags.isOn("golden-path-example-count"), false);
});

test("a flag the answer does not name reads as off", async () => {
  const flags = await readFlags({ fetch: answering(`{"${FLAG}": true}`) });
  assert.equal(flags.isOn("golden-path-example-other"), false);
});

test("a flag the answer sets to JSON true reads as on", async () => {
  const flags = await readFlags({ fetch: answering(`{"${FLAG}": true}`) });
  assert.equal(flags.isOn(FLAG), true);
});

test("the reader asks the BFF for its flags on the same host, under /api", async () => {
  const requested = [];
  await readFlags({
    fetch: async (url) => {
      requested.push(url);
      return { ok: true, status: 200, json: async () => ({}) };
    },
  });
  assert.deepEqual(requested, ["/api/flags"]);
});
