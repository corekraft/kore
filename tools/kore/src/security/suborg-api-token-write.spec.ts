import { expect, test } from "vitest";
import type { Caller } from "./secrets-api.js";
import {
  acmeBilling,
  acmeCaller,
  acmeReader,
  acmeWriter,
  consumers,
  fakeStore,
  globexCaller,
  globexRoleless,
  requestA,
  requestB,
  writerFor,
} from "./suborg-api-token-write-support.js";

const newerMessage =
  "A newer version of API token billing-sync of suborg acme exists, so keep wrote nothing. Read the current version with find. Then run rotate at that version, but only if this value is still the newest token.";
const deletedMessage =
  "The newest version of API token billing-sync of suborg acme was deleted or destroyed, so keep wrote nothing. If an operator restores that version in OpenBao, then run rotate at that version. If that version does not come back, keep the token under a new name and move its consumers to that name.";

test("keeps the API token under its request ID in one write, with the value out of the log", async () => {
  const fake = fakeStore();
  await writerFor(fake).keep(acmeCaller, acmeBilling, requestA);
  expect(fake.writes).toEqual([
    {
      suborg: "acme",
      name: "billing-sync",
      value: acmeBilling.value,
      requestId: requestA,
    },
  ]);
  expect(fake.logs.join("\n")).not.toContain(acmeBilling.value);
});

test("a keep sent again with the same request ID resumes at its version and writes nothing", async () => {
  const fake = fakeStore();
  const writer = writerFor(fake);
  await writer.keep(acmeCaller, acmeBilling, requestA);
  const again = await writer.keep(acmeCaller, acmeBilling, requestA);
  expect(again).toEqual({ version: 1, resumed: true });
  expect(fake.writes).toHaveLength(1);
});

test("a keep sent again with the same request ID and another value writes nothing, and its log says that the version of the request ID stands", async () => {
  const fake = fakeStore();
  const writer = writerFor(fake);
  await writer.keep(acmeCaller, acmeBilling, requestA);
  const other = { ...acmeBilling, value: `${acmeBilling.value}-other` };
  await writer.keep(acmeCaller, other, requestA);
  expect(fake.writes).toHaveLength(1);
  expect(fake.logs).toContain(
    `Keep of API token billing-sync of suborg acme wrote nothing. The version of request ID ${requestA} stands at version 1.`,
  );
  expect(fake.logs.join("\n")).not.toContain(other.value);
});

test("a keep whose request ID is written between its read and its write resumes at version 1 and writes nothing more", async () => {
  const fake = fakeStore();
  const writer = writerFor(fake);
  const readKeys = fake.store.readTokenKeys;
  let raced = false;
  fake.store.readTokenKeys = async (suborg, name) => {
    const before = await readKeys(suborg, name);
    if (!raced) {
      raced = true;
      await fake.store.writeToken(suborg, name, acmeBilling.value, requestA, 0);
    }
    return before;
  };
  const written = await writer.keep(acmeCaller, acmeBilling, requestA);
  expect(written).toEqual({ version: 1, resumed: true });
  expect(fake.writes).toHaveLength(1);
});

test("a keep sent again after its write lost the response resumes at version 1 and writes nothing more", async () => {
  const fake = fakeStore();
  const writer = writerFor(fake);
  const writeToken = fake.store.writeToken;
  fake.store.writeToken = async (...args) => {
    await writeToken(...args);
    throw new Error(
      "The response to the write was lost. Send the request again.",
    );
  };
  await expect(writer.keep(acmeCaller, acmeBilling, requestA)).rejects.toThrow(
    /response to the write was lost/,
  );
  fake.store.writeToken = writeToken;
  const again = await writer.keep(acmeCaller, acmeBilling, requestA);
  expect(again).toEqual({ version: 1, resumed: true });
  expect(fake.writes).toHaveLength(1);
});

test("a keep sent again with an old request ID, when a newer version holds that request key, is refused and changes nothing", async () => {
  const fake = fakeStore();
  const writer = writerFor(fake);
  await writer.keep(acmeCaller, acmeBilling, requestA);
  fake.held.set("acme/billing-sync", {
    version: 2,
    value: acmeBilling.value,
    requestId: requestA,
  });
  await expect(writer.keep(acmeCaller, acmeBilling, requestA)).rejects.toThrow(
    new Error(newerMessage),
  );
  expect(fake.writes).toHaveLength(1);
  expect(fake.held.get("acme/billing-sync")?.version).toBe(2);
});

test("keep writes only a token that does not exist yet, so a second keep with a new request ID is refused with the find-then-rotate text", async () => {
  const fake = fakeStore();
  const writer = writerFor(fake);
  await writer.keep(acmeCaller, acmeBilling, requestA);
  await expect(writer.keep(acmeCaller, acmeBilling, requestB)).rejects.toThrow(
    new Error(newerMessage),
  );
  expect(fake.calls).toContain("writeToken acme billing-sync expected 0");
  expect(fake.writes).toHaveLength(1);
  expect(fake.held.get("acme/billing-sync")?.version).toBe(1);
});

test("keep after the newest version was deleted or destroyed is refused with the one text that names the restore and the new name, not the newer-version text", async () => {
  const fake = fakeStore();
  const writer = writerFor(fake);
  await writer.keep(acmeCaller, acmeBilling, requestA);
  fake.deleteNewest("acme", "billing-sync");
  await expect(writer.keep(acmeCaller, acmeBilling, requestB)).rejects.toThrow(
    new Error(deletedMessage),
  );
  expect(fake.writes).toHaveLength(1);
});

test("rotate after the newest version was deleted or destroyed is refused with the one text that names the restore and the new name, before any roll", async () => {
  const fake = fakeStore();
  const rolled: string[] = [];
  const rollout = {
    consumers,
    rollUnlessOlder: async (consumer: string) => {
      rolled.push(consumer);
    },
  };
  await writerFor(fake).keep(acmeCaller, acmeBilling, requestA);
  fake.deleteNewest("acme", "billing-sync");
  await expect(
    writerFor(fake).rotate(acmeCaller, acmeBilling, requestB, 1, rollout),
  ).rejects.toThrow(
    new Error(
      "The newest version of API token billing-sync of suborg acme was deleted or destroyed, so rotate wrote nothing. If an operator restores that version in OpenBao, then run rotate at that version. If that version does not come back, keep the token under a new name and move its consumers to that name.",
    ),
  );
  expect(rolled).toEqual([]);
  expect(fake.writes).toHaveLength(1);
});

test("refuses a caller of another suborg with one neutral message, whether or not the token exists, and touches no store", async () => {
  const fake = fakeStore();
  await writerFor(fake).keep(acmeCaller, acmeBilling, requestA);
  const before = fake.calls.length;
  const attempts = await Promise.allSettled([
    writerFor(fake).keep(globexCaller, acmeBilling, requestB),
    writerFor(fake).keep(
      globexCaller,
      { ...acmeBilling, name: "x-sync" },
      requestB,
    ),
  ]);
  const messages = attempts.map((attempt) =>
    attempt.status === "rejected"
      ? (attempt.reason as Error).message
      : "accepted",
  );
  expect(new Set(messages).size).toBe(1);
  expect(messages[0]).toMatch(/was refused/);
  expect(messages[0]).not.toContain("acme");
  expect(messages[0]).not.toContain("billing-sync");
  expect(fake.calls.slice(before)).toEqual([]);
  expect(fake.logs.join("\n")).toContain("to the caller of suborg globex");
  expect(fake.logs.join("\n")).not.toContain(acmeBilling.value);
});

test("a caller of another suborg gets the neutral refusal, even when it also lacks the role the call needs", async () => {
  const fake = fakeStore();
  const message = await writerFor(fake)
    .keep(globexRoleless, acmeBilling, requestA)
    .then(
      () => "accepted",
      (error: Error) => error.message,
    );
  expect(message).toMatch(/was refused/);
  expect(message).not.toMatch(/role/);
  expect(fake.calls).toEqual([]);
});

test("keep needs the write role, and a refused caller reaches no store", async () => {
  const fake = fakeStore();
  await writerFor(fake).keep(acmeCaller, acmeBilling, requestA);
  const before = fake.calls.length;
  await expect(
    writerFor(fake).keep(acmeReader, acmeBilling, requestB),
  ).rejects.toThrow(/write role/);
  expect(fake.calls.slice(before)).toEqual([]);
  expect(fake.writes).toHaveLength(1);
});

test("a caller of the right suborg who lacks the role gets an error that names the role", async () => {
  const fake = fakeStore();
  const message = await writerFor(fake)
    .keep(acmeWriter, acmeBilling, requestA)
    .then(
      () => "accepted",
      (error: Error) => error.message,
    );
  expect(message).toBe("accepted");
  const reader: Caller = { suborg: "acme", roles: ["read"] };
  const refusal = await writerFor(fake)
    .keep(reader, acmeBilling, requestA)
    .then(
      () => "accepted",
      (error: Error) => error.message,
    );
  expect(refusal).toMatch(/write role/);
  expect(refusal).not.toMatch(/was refused/);
  expect(fake.calls).toEqual([
    "readTokenKeys acme billing-sync",
    "writeToken acme billing-sync expected 0",
  ]);
});

test("refuses a suborg or name outside the permitted form before the store is called, and never echoes a value", async () => {
  const leaked = ["tok", "secret-value-1"].join("/");
  const cases: [string, string][] = [
    ["../globex", "billing-sync"],
    ["acme/x", "billing-sync"],
    ["Acme", "billing-sync"],
    ["acme", "a.b"],
    ["acme", ""],
    ["acme", leaked],
  ];
  for (const [suborg, name] of cases) {
    const fake = fakeStore();
    const message = await writerFor(fake)
      .keep(acmeCaller, { ...acmeBilling, suborg, name }, requestA)
      .then(
        () => "accepted",
        (error: Error) => error.message,
      );
    expect(message).not.toBe("accepted");
    expect(message).not.toContain(leaked);
    expect(fake.calls).toEqual([]);
  }
});

test("refuses a suborg that starts with kore-, with the reserved-prefix message, before the store is called", async () => {
  const fake = fakeStore();
  const kore: Caller = { suborg: "kore-acme", roles: ["read", "write"] };
  const token = { ...acmeBilling, suborg: "kore-acme" };
  await expect(writerFor(fake).keep(kore, token, requestA)).rejects.toThrow(
    new Error(
      "The suborg kore-acme starts with kore-, which the platform reserves. Rename the suborg, then retry.",
    ),
  );
  expect(fake.calls).toEqual([]);
});

test("refuses a request ID that is not a lower-case UUID before the store is called", async () => {
  const fake = fakeStore();
  const writer = writerFor(fake);
  for (const id of [
    "",
    "request-1",
    requestA.toUpperCase(),
    acmeBilling.value,
  ]) {
    await expect(writer.keep(acmeCaller, acmeBilling, id)).rejects.toThrow(
      /request ID/,
    );
  }
  expect(fake.calls).toEqual([]);
});

test("refuses every call while the suborg-api-token-store flag is off, and the store is never touched", async () => {
  const fake = fakeStore();
  await expect(
    writerFor(fake, false).keep(acmeCaller, acmeBilling, requestA),
  ).rejects.toThrow(/suborg-api-token-store flag is off/);
  expect(fake.calls).toEqual([]);
});

test("an OpenBao error on keep carries no token value and no cause", async () => {
  const fake = fakeStore();
  fake.failure.write = `OpenBao echoed ${acmeBilling.value} in its error`;
  const error = (await writerFor(fake)
    .keep(acmeCaller, acmeBilling, requestA)
    .catch((caught: Error) => caught)) as Error;
  expect(error.message).not.toContain(acmeBilling.value);
  expect(error.cause).toBeUndefined();
});
