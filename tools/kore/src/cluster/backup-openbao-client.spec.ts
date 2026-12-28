import { expect, test, vi } from "vitest";
import { openbaoClient } from "./backup-openbao.js";

const SNAPSHOT = Buffer.from("raft snapshot bytes");
const TOKEN = ["hvs", "fake-client-token"].join(".");
const JWT = ["fake", "service-account-jwt"].join(".");
const ADDRESS = "http://openbao.example:8200";
const CAUSE = "connect ECONNREFUSED 10.0.0.5:8200";
const ACTION =
  "check KORE_OPENBAO_ADDR, that the OpenBao pod runs, and that the job's NetworkPolicy allows its port";

function unreachable(cause: string): TypeError {
  return Object.assign(new TypeError("fetch failed"), {
    cause: new Error(cause),
  });
}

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
      redirect: "error",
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
  const fetch = vi.fn(
    async () => new Response(new Uint8Array(SNAPSHOT), { status: 200 }),
  );
  const client = openbaoClient(
    "http://openbao.example:8200",
    fetch as unknown as typeof globalThis.fetch,
  );
  await expect(client.snapshot(TOKEN)).resolves.toEqual(SNAPSHOT);
  expect(fetch).toHaveBeenCalledWith(
    "http://openbao.example:8200/v1/sys/storage/raft/snapshot",
    { headers: { "X-Vault-Token": TOKEN }, redirect: "error" },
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
    { redirect: "error" },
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

test("a login that cannot reach OpenBao names the step, the address, the cause and the fix, and reads nothing", async () => {
  const fetch = vi.fn(async () => {
    throw unreachable(CAUSE);
  });
  const client = openbaoClient(
    `${ADDRESS}/`,
    fetch as unknown as typeof globalThis.fetch,
  );
  const error: unknown = await client
    .login(JWT, "kore-openbao-snapshot")
    .catch((caught: unknown) => caught);
  expect((error as Error).message).toBe(
    `OpenBao did not answer the Kubernetes login at ${ADDRESS} (${CAUSE}); ${ACTION}; nothing was read`,
  );
});

test("a Raft snapshot read that cannot reach OpenBao names the step, the address, the cause and the fix, and encrypts and stores nothing", async () => {
  const fetch = vi.fn(async () => {
    throw unreachable(CAUSE);
  });
  const client = openbaoClient(
    ADDRESS,
    fetch as unknown as typeof globalThis.fetch,
  );
  const error: unknown = await client
    .snapshot(TOKEN)
    .catch((caught: unknown) => caught);
  expect((error as Error).message).toBe(
    `OpenBao did not answer the Raft snapshot read at ${ADDRESS} (${CAUSE}); ${ACTION}; nothing was encrypted or stored`,
  );
});

test("a transport error that echoes the token of the snapshot read names no token", async () => {
  const fetch = vi.fn(async () => {
    throw unreachable(`socket reset while sending ${TOKEN}`);
  });
  const client = openbaoClient(
    ADDRESS,
    fetch as unknown as typeof globalThis.fetch,
  );
  const error: unknown = await client
    .snapshot(TOKEN)
    .catch((caught: unknown) => caught);
  expect((error as Error).message).toBe(
    `OpenBao did not answer the Raft snapshot read at ${ADDRESS} (socket reset while sending <redacted>); ${ACTION}; nothing was encrypted or stored`,
  );
  expect((error as Error).message).not.toContain(TOKEN);
});

test("a seal status read that cannot reach OpenBao names the step, the address, the cause and the fix, and encrypts and stores nothing", async () => {
  const fetch = vi.fn(async () => {
    throw unreachable(CAUSE);
  });
  const client = openbaoClient(
    ADDRESS,
    fetch as unknown as typeof globalThis.fetch,
  );
  const error: unknown = await client
    .version()
    .catch((caught: unknown) => caught);
  expect((error as Error).message).toBe(
    `OpenBao did not answer the seal status read at ${ADDRESS} (${CAUSE}); ${ACTION}; nothing was encrypted or stored`,
  );
});
