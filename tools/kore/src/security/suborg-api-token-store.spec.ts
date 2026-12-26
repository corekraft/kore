import { expect, test } from "vitest";
import { suborgTokenStore } from "./suborg-api-token-store.js";
import type {
  SuborgApiToken,
  TokenConsumer,
} from "./suborg-api-token-store.js";

const fakeValue = (...parts: string[]) => parts.join("-");

const acmeBilling: SuborgApiToken = {
  suborg: "acme",
  name: "billing-sync",
  value: fakeValue("token", "acme", "billing", "sync"),
};

const acmeAudit: SuborgApiToken = {
  suborg: "acme",
  name: "audit-sync",
  value: fakeValue("token", "acme", "audit", "sync"),
};

const globexBilling: SuborgApiToken = {
  suborg: "globex",
  name: "billing-sync",
  value: fakeValue("token", "globex", "billing", "sync"),
};

const consumers: readonly TokenConsumer[] = [
  { name: "billing-job", token: acmeBilling },
  { name: "billing-report-job", token: acmeBilling },
  { name: "audit-job", token: acmeAudit },
  { name: "ledger-job", token: globexBilling },
];

test("keeps the API token of a suborg in the store of that suborg", () => {
  expect(suborgTokenStore.keep(acmeBilling)).toEqual({
    suborgStore: "suborg-acme",
  });
});

test("keeps the API token value out of the name of the suborg store", () => {
  expect(suborgTokenStore.keep(acmeBilling).suborgStore).not.toContain(
    acmeBilling.value,
  );
});

test("accepts an API token for the suborg it belongs to", () => {
  expect(suborgTokenStore.use(acmeBilling, "acme")).toEqual({
    accepted: true,
  });
});

test("refuses an API token for another suborg, and the refusal names the suborg of the token", () => {
  const decision = suborgTokenStore.use(acmeBilling, "globex");
  expect(decision).toMatchObject({
    accepted: false,
    message: expect.stringContaining("belongs to suborg `acme`"),
  });
  expect(JSON.stringify(decision)).not.toContain(acmeBilling.value);
});

test("rolls only the consumers of an API token on its rotation", () => {
  expect(suborgTokenStore.rotate(acmeBilling, consumers).rolled).toEqual([
    "billing-job",
    "billing-report-job",
  ]);
});

test("rolls no consumer of a token with the same name in another suborg", () => {
  expect(suborgTokenStore.rotate(globexBilling, consumers).rolled).toEqual([
    "ledger-job",
  ]);
});

test("rolls nothing when no consumer holds the API token", () => {
  const unused: SuborgApiToken = {
    suborg: "acme",
    name: "unused-sync",
    value: fakeValue("token", "acme", "unused", "sync"),
  };
  expect(suborgTokenStore.rotate(unused, consumers).rolled).toEqual([]);
});
