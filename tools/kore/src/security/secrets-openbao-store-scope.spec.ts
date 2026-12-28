import { expect, test, vi } from "vitest";
import { openBaoSecretStore, type Transport } from "./secrets-openbao-store.js";

const word = (...parts: string[]) => parts.join("-");
const value = word("value", "under", "test");
const address = "https://openbao.test:8200";
const acmeToken = word("token", "issued", "for", "acme");

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function scopedStore(transport: Transport) {
  return openBaoSecretStore({
    address,
    token: () => acmeToken,
    transport,
    flagOn: () => true,
    suborg: "acme",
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

test("a store scoped to one suborg refuses a write, a delete and a list of another suborg, and OpenBao is never called", async () => {
  const transport = vi.fn<Transport>(async () => json(200, {}));
  const store = scopedStore(transport);
  expect(
    await failureOf(store.write("globex/billing/api-key", value)),
  ).toContain("serves the suborg acme");
  expect(await failureOf(store.delete("globex/billing/api-key"))).toContain(
    "serves the suborg acme",
  );
  expect(await failureOf(store.list("globex"))).toContain(
    "serves the suborg acme",
  );
  expect(transport).not.toHaveBeenCalled();
});

test("a store scoped to one suborg sends the write of its own suborg to OpenBao", async () => {
  const transport = vi.fn<Transport>(async () =>
    json(200, { data: { version: 1 } }),
  );
  expect(
    await scopedStore(transport).write("acme/billing/api-key", value),
  ).toEqual({ version: 1 });
  expect(transport).toHaveBeenCalledTimes(1);
});

test("a store scoped to one suborg refuses to read the version of another suborg's secret, and OpenBao is never called", async () => {
  const transport = vi.fn<Transport>(async () => json(200, {}));
  expect(
    await failureOf(
      scopedStore(transport).currentVersion("globex/billing/api-key"),
    ),
  ).toContain("serves the suborg acme");
  expect(transport).not.toHaveBeenCalled();
});
