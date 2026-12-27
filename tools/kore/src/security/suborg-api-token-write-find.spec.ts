import { expect, test } from "vitest";
import type { Caller } from "./secrets-api.js";
import {
  acmeBilling,
  acmeCaller,
  acmeWriter,
  fakeStore,
  globexCaller,
  requestA,
  writerFor,
} from "./suborg-api-token-write-support.js";

test("finds a kept token by its suborg and name, with its version and no value, and finds nothing for another name", async () => {
  const fake = fakeStore();
  await writerFor(fake).keep(acmeCaller, acmeBilling, requestA);
  const found = await writerFor(fake).find(acmeCaller, "acme", "billing-sync");
  expect(found).toEqual({ name: "billing-sync", versions: [1] });
  expect(JSON.stringify(found)).not.toContain(acmeBilling.value);
  expect(
    await writerFor(fake).find(acmeCaller, "acme", "audit-sync"),
  ).toBeUndefined();
});

test("find passes a store failure on unchanged", async () => {
  const fake = fakeStore();
  fake.failure.list = "the store could not list the suborg";
  await expect(
    writerFor(fake).find(acmeCaller, "acme", "billing-sync"),
  ).rejects.toThrow(new Error("the store could not list the suborg"));
});

test("find refuses a caller of another suborg with the neutral message, and touches no store", async () => {
  const fake = fakeStore();
  await writerFor(fake).keep(acmeCaller, acmeBilling, requestA);
  const before = fake.calls.length;
  const message = await writerFor(fake)
    .find(globexCaller, "acme", "billing-sync")
    .then(
      () => "accepted",
      (error: Error) => error.message,
    );
  expect(message).toMatch(/was refused/);
  expect(message).not.toContain("billing-sync");
  expect(fake.calls.slice(before)).toEqual([]);
});

test("find needs the read role, and a caller without it reaches no store", async () => {
  const fake = fakeStore();
  await writerFor(fake).keep(acmeCaller, acmeBilling, requestA);
  const before = fake.calls.length;
  const writerOnly: Caller = acmeWriter;
  await expect(
    writerFor(fake).find(writerOnly, "acme", "billing-sync"),
  ).rejects.toThrow(/read role/);
  expect(fake.calls.slice(before)).toEqual([]);
});

test("find refuses a suborg or name outside the permitted form, and a kore- suborg, before the store is called", async () => {
  const cases: [string, string][] = [
    ["../globex", "billing-sync"],
    ["Acme", "billing-sync"],
    ["acme", "a.b"],
    ["acme", ""],
    ["kore-acme", "billing-sync"],
  ];
  for (const [suborg, name] of cases) {
    const fake = fakeStore();
    const message = await writerFor(fake)
      .find(acmeCaller, suborg, name)
      .then(
        () => "accepted",
        (error: Error) => error.message,
      );
    expect(message).not.toBe("accepted");
    expect(fake.calls).toEqual([]);
  }
});

test("find refuses every call while the suborg-api-token-store flag is off, and the store is never touched", async () => {
  const fake = fakeStore();
  await expect(
    writerFor(fake, false).find(acmeCaller, "acme", "billing-sync"),
  ).rejects.toThrow(/suborg-api-token-store flag is off/);
  expect(fake.calls).toEqual([]);
});
