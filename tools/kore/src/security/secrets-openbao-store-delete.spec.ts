import { expect, test, vi } from "vitest";
import { openBaoSecretStore, type Transport } from "./secrets-openbao-store.js";

const word = (...parts: string[]) => parts.join("-");
const value = word("value", "under", "test");
const address = "https://openbao.test:8200";
const acmeToken = word("token", "issued", "for", "acme");
const metadataRoute = "/v1/secret/metadata/";

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function fakeOpenBao(failWith?: { status: number; body: string }) {
  const stored = new Map<string, string[]>();
  const transport = vi.fn<Transport>(async (input, init) => {
    const url = new URL(input);
    const method = init.method ?? "GET";
    const token = new Headers(init.headers).get("X-Vault-Token");
    if (failWith !== undefined) {
      return new Response(failWith.body, { status: failWith.status });
    }
    if (token !== acmeToken) {
      return json(403, { errors: ["permission denied"] });
    }
    const key = decodeURIComponent(url.pathname.slice(metadataRoute.length));
    if (method === "DELETE") {
      stored.delete(key);
      return new Response(null, { status: 204 });
    }
    const versions = stored.get(key);
    return versions === undefined
      ? json(404, { errors: [] })
      : json(200, { data: { versions: {} } });
  });
  return { transport, stored };
}

function storeWith(transport: Transport) {
  return openBaoSecretStore({
    address,
    token: () => acmeToken,
    transport,
    flagOn: () => true,
  });
}

async function failureOf(promise: Promise<unknown>): Promise<string> {
  const error: unknown = await promise.then(
    () => undefined,
    (caught: unknown) => caught,
  );
  if (!(error instanceof Error)) {
    throw new Error("expected the call to fail, but it succeeded");
  }
  return error.message;
}

test("deletes every version at the metadata path, and sends no value", async () => {
  const fake = fakeOpenBao();
  const store = storeWith(fake.transport);
  await store.delete("acme/billing/api-key");
  expect(fake.transport).toHaveBeenCalledTimes(1);
  const [input, init] = fake.transport.mock.calls[0]!;
  expect(new URL(input).pathname).toBe(
    "/v1/secret/metadata/acme/billing/api-key",
  );
  expect(init.method).toBe("DELETE");
  expect(init.body).toBeUndefined();
});

test("refuses a delete path that leaves the suborg, and OpenBao is never called", async () => {
  const fake = fakeOpenBao();
  const message = await failureOf(
    storeWith(fake.transport).delete("acme/../globex/api-key"),
  );
  expect(message).toContain("must be <suborg>/<service>/<name>");
  expect(fake.transport).not.toHaveBeenCalled();
});

test("refuses a delete while the secrets-api flag is off, before the token or OpenBao is used", async () => {
  const fake = fakeOpenBao();
  const token = vi.fn(() => acmeToken);
  const store = openBaoSecretStore({
    address,
    token,
    transport: fake.transport,
    flagOn: () => false,
  });
  const message = await failureOf(store.delete("acme/billing/api-key"));
  expect(message).toContain("secrets-api");
  expect(token).not.toHaveBeenCalled();
  expect(fake.transport).not.toHaveBeenCalled();
});

test("a refused delete names the path and the status, and its error holds no value", async () => {
  const fake = fakeOpenBao({ status: 403, body: value });
  const message = await failureOf(
    storeWith(fake.transport).delete("acme/billing/api-key"),
  );
  expect(message).toContain("acme/billing/api-key");
  expect(message).toContain("403");
  expect(message).not.toContain(value);
});
