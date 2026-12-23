import assert from "node:assert/strict";
import test from "node:test";
import { checkProd, statusReader, TRIES } from "./prod-answer.mjs";

const ADDRESS = "https://prod.example.test/api/tiles";

function reads(...results) {
  const calls = [];
  const read = async (url) => {
    calls.push(url);
    const next = results.shift();
    if (next instanceof Error) {
      throw next;
    }
    return next;
  };
  return { read, calls };
}

function failure(name, cause) {
  return Object.assign(new Error(`${name} happened`), {
    name,
    ...(cause === undefined ? {} : { cause }),
  });
}

const timeout = () => failure("TimeoutError");
const refused = () => failure("TypeError", { code: "ECONNREFUSED" });

function pauses() {
  const waits = [];
  return { waits, pause: async (ms) => waits.push(ms) };
}

function lines() {
  const out = [];
  return { out, log: (line) => out.push(line) };
}

test("an answer with status 200 passes on the first try, so no second try is made", async () => {
  const { read, calls } = reads(200);
  const result = await checkProd({
    url: ADDRESS,
    read,
    ...pauses(),
    log: () => {},
  });
  assert.deepEqual(result, { answered: true, tries: 1 });
  assert.deepEqual(calls, [ADDRESS]);
});

test("an answer with a client error status passes, because prod answered", async () => {
  const { read } = reads(404);
  const result = await checkProd({
    url: ADDRESS,
    read,
    ...pauses(),
    log: () => {},
  });
  assert.deepEqual(result, { answered: true, tries: 1 });
});

test("a server error on the first try and an answer on the second passes", async () => {
  const { read } = reads(503, 200);
  const result = await checkProd({
    url: ADDRESS,
    read,
    ...pauses(),
    log: () => {},
  });
  assert.deepEqual(result, { answered: true, tries: 2 });
});

test("a timeout on the first two tries and an answer on the third passes", async () => {
  const { read, calls } = reads(timeout(), timeout(), 200);
  const result = await checkProd({
    url: ADDRESS,
    read,
    ...pauses(),
    log: () => {},
  });
  assert.deepEqual(result, { answered: true, tries: 3 });
  assert.equal(calls.length, 3);
});

test("a timeout on every try fails after exactly three tries", async () => {
  const { read, calls } = reads(timeout(), timeout(), timeout());
  const result = await checkProd({
    url: ADDRESS,
    read,
    ...pauses(),
    log: () => {},
  });
  assert.equal(result.answered, false);
  assert.equal(TRIES, 3);
  assert.equal(calls.length, 3);
});

test("a connection failure counts as no answer, the same as a timeout", async () => {
  const { read } = reads(refused(), refused(), refused());
  const result = await checkProd({
    url: ADDRESS,
    read,
    ...pauses(),
    log: () => {},
  });
  assert.equal(result.answered, false);
});

test("a server error on every try fails the check", async () => {
  const { read } = reads(500, 502, 503);
  const result = await checkProd({
    url: ADDRESS,
    read,
    ...pauses(),
    log: () => {},
  });
  assert.equal(result.answered, false);
});

test("the check waits between tries and never after the last one", async () => {
  const { read } = reads(timeout(), timeout(), timeout());
  const { waits, pause } = pauses();
  await checkProd({ url: ADDRESS, read, pause, gapMs: 5000, log: () => {} });
  assert.deepEqual(waits, [5000, 5000]);
});

test("the log names each try and its result, and never names the address", async () => {
  const { read } = reads(timeout(), 200);
  const { out, log } = lines();
  await checkProd({ url: ADDRESS, read, ...pauses(), log });
  assert.deepEqual(out, [
    "Try 1 of 3: prod did not answer (TimeoutError).",
    "Try 2 of 3: prod answered with status 200.",
  ]);
  assert.ok(out.every((line) => !line.includes("example.test")));
});

test("a failed check says that prod did not answer on three tries and when prod is read again", async () => {
  const { read } = reads(timeout(), timeout(), timeout());
  const result = await checkProd({
    url: ADDRESS,
    read,
    ...pauses(),
    log: () => {},
  });
  assert.match(result.message, /^Prod did not answer on 3 tries in a row\./);
  assert.match(result.message, /5xx status/);
  assert.match(
    result.message,
    /next scheduled run of prod-answer-check reads prod again/,
  );
});

test("the status reader asks the address once with a timeout signal and returns the status", async () => {
  const seen = [];
  const fakeFetch = async (url, options) => {
    seen.push({ url, signal: options.signal, redirect: options.redirect });
    return { status: 200 };
  };
  const read = statusReader(fakeFetch);
  assert.equal(await read(ADDRESS), 200);
  assert.equal(seen.length, 1);
  assert.equal(seen[0].url, ADDRESS);
  assert.ok(seen[0].signal instanceof AbortSignal);
  assert.equal(seen[0].redirect, "manual");
});

test("a redirect status passes on the first try, because prod answered with it", async () => {
  const { read, calls } = reads(302);
  const result = await checkProd({
    url: ADDRESS,
    read,
    ...pauses(),
    log: () => {},
  });
  assert.deepEqual(result, { answered: true, tries: 1 });
  assert.equal(calls.length, 1);
});

test("a TypeError with no cause is a bug in the check, so it stops the check", async () => {
  const { read, calls } = reads(failure("TypeError"));
  await assert.rejects(
    checkProd({ url: ADDRESS, read, ...pauses(), log: () => {} }),
    { name: "TypeError" },
  );
  assert.equal(calls.length, 1);
});

test("an address with a scheme other than http or https stops the check before any try", async () => {
  const { read, calls } = reads(200);
  await assert.rejects(
    checkProd({
      url: "htps://prod.example.test/api/tiles",
      read,
      ...pauses(),
      log: () => {},
    }),
    /PROD_TILES_URL/,
  );
  assert.equal(calls.length, 0);
});

test("the status reader rejects when the request fails, so the try counts as no answer", async () => {
  const read = statusReader(async () => {
    throw refused();
  });
  await assert.rejects(read(ADDRESS), { name: "TypeError" });
});

test("a connection failure names its error code, and the log still names no address", async () => {
  const dnsFailure = Object.assign(new Error("fetch failed"), {
    name: "TypeError",
    cause: { code: "ENOTFOUND" },
  });
  const { read } = reads(dnsFailure, 200);
  const { out, log } = lines();
  await checkProd({ url: ADDRESS, read, ...pauses(), log });
  assert.equal(
    out[0],
    "Try 1 of 3: prod did not answer (TypeError, ENOTFOUND).",
  );
  assert.ok(out.every((line) => !line.includes("example.test")));
});

test("an error that is not a network failure stops the check instead of counting as no answer", async () => {
  const { read, calls } = reads(failure("ReferenceError"));
  await assert.rejects(
    checkProd({ url: ADDRESS, read, ...pauses(), log: () => {} }),
    { name: "ReferenceError" },
  );
  assert.equal(calls.length, 1);
});

test("a malformed address stops the check before any try, with an error that names the setting", async () => {
  const { read, calls } = reads(200);
  await assert.rejects(
    checkProd({ url: "not a web address", read, ...pauses(), log: () => {} }),
    /PROD_TILES_URL/,
  );
  assert.equal(calls.length, 0);
});
