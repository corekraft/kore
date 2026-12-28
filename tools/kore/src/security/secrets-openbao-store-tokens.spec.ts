import { expect, test } from "vitest";
import { fakeBao, storeFor, value } from "./secrets-openbao-store-support.js";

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
