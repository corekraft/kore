import { expect, test, vi } from "vitest";
import { openBaoSecretStore, type Transport } from "./secrets-openbao-store.js";

const address = "https://openbao.test:8200";
const path = "acme/billing/api-key";
const metadataUrl = `${address}/v1/kore-suborgs/metadata/${path}`;

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function storeWith(answer: () => Response, flagOn = true) {
  const transport = vi.fn<Transport>(async () => answer());
  const store = openBaoSecretStore({
    address,
    token: () => "token-issued-for-acme",
    flagOn: () => flagOn,
    transport,
  });
  return { store, transport };
}

test("deletes every version of a secret through the metadata route, with the store token", async () => {
  const { store, transport } = storeWith(
    () => new Response(null, { status: 204 }),
  );
  await store.delete(path);
  expect(transport).toHaveBeenCalledTimes(1);
  const [url, init] = transport.mock.calls[0]!;
  expect(url).toBe(metadataUrl);
  expect(init.method).toBe("DELETE");
  expect((init.headers as Record<string, string>)["X-Vault-Token"]).toBe(
    "token-issued-for-acme",
  );
});

test("reads the current version of a secret from its metadata", async () => {
  const { store, transport } = storeWith(() =>
    json(200, { data: { current_version: 3, versions: { "1": {}, "3": {} } } }),
  );
  expect(await store.currentVersion(path)).toBe(3);
  expect(transport.mock.calls[0]![0]).toBe(metadataUrl);
});

test("reads no current version for a secret that OpenBao does not hold", async () => {
  const { store } = storeWith(() => json(404, { errors: [] }));
  expect(await store.currentVersion(path)).toBeUndefined();
});

test("refuses a delete that OpenBao does not accept, and names the status", async () => {
  const { store } = storeWith(() => json(403, { errors: ["denied"] }));
  await expect(store.delete(path)).rejects.toThrow("status 403");
});

test("refuses a delete while the flag is off, and sends no request", async () => {
  const { store, transport } = storeWith(() => json(204, {}), false);
  await expect(store.delete(path)).rejects.toThrow("secrets-api");
  expect(transport).not.toHaveBeenCalled();
});

test("refuses a delete of a path that is not suborg, service and name, and sends no request", async () => {
  const { store, transport } = storeWith(() => json(204, {}));
  await expect(store.delete("acme/billing")).rejects.toThrow(
    "must be <suborg>/<service>/<name>",
  );
  expect(transport).not.toHaveBeenCalled();
});

test("the delete and the version read refuse a service that starts with kore-, and send no request", async () => {
  const reserved = "acme/kore-api-tokens/billing-sync";
  const { store, transport } = storeWith(() => json(204, {}));
  await expect(store.delete(reserved)).rejects.toThrow(
    /reserves for API tokens/,
  );
  await expect(store.currentVersion(reserved)).rejects.toThrow(
    /reserves for API tokens/,
  );
  expect(transport).not.toHaveBeenCalled();
});
