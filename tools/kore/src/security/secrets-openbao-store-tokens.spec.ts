import { expect, test } from "vitest";
import {
  address,
  fakeBao,
  json,
  openBaoToken,
  requestId,
  storeAnswering,
  storeFor,
  value,
  oldValue,
} from "./secrets-openbao-store-support.js";
import { openBaoSecretStore } from "./secrets-openbao-store.js";

const tokenPath = "/v1/kore-suborgs/subkeys/acme/kore-api-tokens/billing-sync";

test("readTokenKeys reads the subkeys of the current version, and returns key names with no value", async () => {
  const bao = fakeBao();
  bao.seed("acme/kore-api-tokens/billing-sync", { value: oldValue });
  bao.seed("acme/kore-api-tokens/billing-sync", { value });
  const result = await storeFor(bao).readTokenKeys("acme", "billing-sync");
  expect(result).toEqual({ version: 2, keys: ["value"] });
  expect(JSON.stringify(result)).not.toContain(value);
  expect(bao.requests).toEqual([{ method: "GET", path: tokenPath, body: "" }]);
});

test("readTokenKeys answers nothing for a token that holds no version", async () => {
  expect(
    await storeFor(fakeBao()).readTokenKeys("acme", "billing-sync"),
  ).toBeUndefined();
});

test("readTokenKeys names the refusal of OpenBao, and its error holds no value", async () => {
  const store = storeAnswering(async () =>
    json(500, { errors: [`the value ${value} is in this answer`] }),
  );
  const error = await store
    .readTokenKeys("acme", "billing-sync")
    .catch((caught: unknown) => caught);
  expect((error as Error).message).toMatch(/refused the read/);
  expect((error as Error).message).not.toContain(value);
});

test("readTokenKeys refuses a suborg that starts with kore-, before any request", async () => {
  const bao = fakeBao();
  await expect(
    storeFor(bao).readTokenKeys("kore-acme", "billing-sync"),
  ).rejects.toThrow(/starts with kore-/);
  expect(bao.requests).toEqual([]);
});

test("readTokenKeys refuses a token name or suborg that is not one segment, before any request", async () => {
  const bao = fakeBao();
  const store = storeFor(bao);
  const cases: [string, string][] = [
    ["acme", "a/b"],
    ["acme", ".."],
    ["acme", ""],
    ["acme/x", "billing-sync"],
  ];
  for (const [suborg, name] of cases) {
    await expect(store.readTokenKeys(suborg, name)).rejects.toThrow();
  }
  expect(bao.requests).toEqual([]);
});

test("readTokenKeys refuses an answer that gives no version, and names the path", async () => {
  const store = storeAnswering(async () =>
    json(200, { data: { subkeys: { value: null } } }),
  );
  await expect(store.readTokenKeys("acme", "billing-sync")).rejects.toThrow(
    /acme\/kore-api-tokens\/billing-sync/,
  );
});

test("the general write refuses a service that starts with kore-, before any request", async () => {
  const bao = fakeBao();
  const store = storeFor(bao);
  await expect(
    store.write("acme/kore-api-tokens/billing-sync", value),
  ).rejects.toThrow(/reserves for API tokens/);
  await expect(store.write("acme/kore-other/key", value)).rejects.toThrow(
    /reserves for API tokens/,
  );
  expect(bao.requests).toEqual([]);
});

test("the general write refuses a suborg that starts with kore-, before any request", async () => {
  const bao = fakeBao();
  await expect(
    storeFor(bao).write("kore-acme/billing/api-key", value),
  ).rejects.toThrow(/starts with kore-/);
  expect(bao.requests).toEqual([]);
});

test("the general write still writes a service that does not start with kore-", async () => {
  const bao = fakeBao();
  const result = await storeFor(bao).write("acme/billing/api-key", value);
  expect(result).toEqual({ version: 1 });
  expect(bao.requests).toHaveLength(1);
});

test("the general list leaves out the entries of kore- services, and keeps the others", async () => {
  const bao = fakeBao();
  bao.seed("acme/kore-api-tokens/billing-sync", { value });
  bao.seed("acme/billing/api-key", { value });
  const names = (await storeFor(bao).list("acme")).map(
    (summary) => summary.name,
  );
  expect(names).toEqual(["billing/api-key"]);
});

test("the general list refuses a suborg that starts with kore-, before any request", async () => {
  const bao = fakeBao();
  await expect(storeFor(bao).list("kore-acme")).rejects.toThrow(
    /starts with kore-/,
  );
  expect(bao.requests).toEqual([]);
});

test("listTokens lists the token names of its suborg, without the service prefix", async () => {
  const bao = fakeBao();
  bao.seed("acme/kore-api-tokens/billing-sync", { value });
  bao.seed("acme/kore-api-tokens/audit-sync", { value });
  bao.seed("acme/billing/api-key", { value });
  const names = (await storeFor(bao).listTokens("acme"))
    .map((summary) => summary.name)
    .sort();
  expect(names).toEqual(["audit-sync", "billing-sync"]);
});

test("listTokens answers nothing for a suborg that holds no token", async () => {
  expect(await storeFor(fakeBao()).listTokens("globex")).toEqual([]);
});

test("the token reads refuse every call while the secrets flag is off, and send nothing", async () => {
  const bao = fakeBao();
  const store = storeFor(bao, false);
  await expect(store.readTokenKeys("acme", "billing-sync")).rejects.toThrow(
    /flag is off/,
  );
  await expect(store.listTokens("acme")).rejects.toThrow(/flag is off/);
  expect(bao.requests).toEqual([]);
});

test("the token methods refuse a suborg that the store does not serve, and send no request", async () => {
  const bao = fakeBao();
  const store = openBaoSecretStore({
    address,
    token: () => openBaoToken,
    flagOn: () => true,
    transport: bao.transport,
    suborg: "acme",
  });
  await expect(
    store.writeToken("globex", "billing-sync", value, requestId, 0),
  ).rejects.toThrow(/serves the suborg acme/);
  await expect(store.readTokenKeys("globex", "billing-sync")).rejects.toThrow(
    /serves the suborg acme/,
  );
  await expect(store.listTokens("globex")).rejects.toThrow(
    /serves the suborg acme/,
  );
  expect(bao.requests).toEqual([]);
  expect(await store.listTokens("acme")).toEqual([]);
});
