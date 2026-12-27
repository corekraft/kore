import { expect, test, vi } from "vitest";
import { openbaoClient } from "./backup-openbao.js";

const TOKEN = ["hvs", "fake-client-token"].join(".");
const JWT = ["fake", "service-account-jwt"].join(".");
const SNAPSHOT = Buffer.from([0, 255, 1, 2, 3]);

test("login posts the job's token and the role, and returns the client token that OpenBao issues", async () => {
  const fetch = vi.fn(
    async () =>
      new Response(JSON.stringify({ auth: { client_token: TOKEN } }), {
        status: 200,
      }),
  );
  const client = openbaoClient(
    "http://openbao.example:8200/",
    fetch as unknown as typeof globalThis.fetch,
  );
  await expect(client.login(JWT, "kore-openbao-snapshot")).resolves.toBe(TOKEN);
  expect(fetch).toHaveBeenCalledWith(
    "http://openbao.example:8200/v1/auth/kubernetes/login",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jwt: JWT, role: "kore-openbao-snapshot" }),
    },
  );
});

test("a refused login names the role and the HTTP status, and never the response text", async () => {
  const fetch = vi.fn(
    async () => new Response(`denied, token ${TOKEN}`, { status: 403 }),
  );
  const client = openbaoClient(
    "http://openbao.example:8200",
    fetch as unknown as typeof globalThis.fetch,
  );
  const error: unknown = await client
    .login(JWT, "kore-openbao-snapshot")
    .catch((caught: unknown) => caught);
  expect((error as Error).message).toBe(
    "OpenBao refused the Kubernetes login as kore-openbao-snapshot (HTTP 403): check that the role exists and is bound to the ServiceAccount of this job; nothing was read",
  );
  expect((error as Error).message).not.toContain(TOKEN);
});

test("the snapshot is read as the bytes OpenBao sends, with the token in its header", async () => {
  const fetch = vi.fn(async () => new Response(SNAPSHOT, { status: 200 }));
  const client = openbaoClient(
    "http://openbao.example:8200",
    fetch as unknown as typeof globalThis.fetch,
  );
  await expect(client.snapshot(TOKEN)).resolves.toEqual(SNAPSHOT);
  expect(fetch).toHaveBeenCalledWith(
    "http://openbao.example:8200/v1/sys/storage/raft/snapshot",
    { headers: { "X-Vault-Token": TOKEN } },
  );
});

test("the server version is the one the seal status reports, read without a token", async () => {
  const fetch = vi.fn(
    async () =>
      new Response(JSON.stringify({ version: "2.7.3" }), { status: 200 }),
  );
  const client = openbaoClient(
    "http://openbao.example:8200",
    fetch as unknown as typeof globalThis.fetch,
  );
  await expect(client.version()).resolves.toBe("2.7.3");
  expect(fetch).toHaveBeenCalledWith(
    "http://openbao.example:8200/v1/sys/seal-status",
  );
});

test("a failed seal status refuses, and says that the job encrypted and stored nothing, because the snapshot was already read", async () => {
  const fetch = vi.fn(async () => new Response("unavailable", { status: 503 }));
  const client = openbaoClient(
    "http://openbao.example:8200",
    fetch as unknown as typeof globalThis.fetch,
  );
  const error: unknown = await client
    .version()
    .catch((caught: unknown) => caught);
  expect((error as Error).message).toBe(
    "OpenBao did not report its seal status (HTTP 503), so the snapshot cannot name the server version; nothing was encrypted or stored",
  );
});

test("a seal status with no version refuses, and says that the job encrypted and stored nothing, because the snapshot was already read", async () => {
  const fetch = vi.fn(async () => new Response("{}", { status: 200 }));
  const client = openbaoClient(
    "http://openbao.example:8200",
    fetch as unknown as typeof globalThis.fetch,
  );
  const error: unknown = await client
    .version()
    .catch((caught: unknown) => caught);
  expect((error as Error).message).toBe(
    "OpenBao's seal status names no version, so the snapshot cannot name the server version; nothing was encrypted or stored",
  );
});
