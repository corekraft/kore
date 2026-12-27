import { expect, test, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import {
  openbaoClient,
  runOpenBaoSnapshot,
  type OpenBaoClient,
  type OpenBaoSnapshotDeps,
  type OpenBaoSnapshotJob,
} from "./backup-openbao.js";
import { sha256 } from "./export-manifest.js";
import { snapshotOf } from "../testing/index.js";

function fakeRecipient(fill: string): string {
  return ["age1", fill.repeat(58)].join("");
}

const NOW = new Date("2026-11-23T04:05:06.000Z");
const VPS = fakeRecipient("q");
const RECOVERY = fakeRecipient("p");
const RECIPIENTS = [VPS, RECOVERY];
const SNAPSHOT = snapshotOf();
const ARMORED =
  "-----BEGIN AGE ENCRYPTED FILE-----\nFAKE\n-----END AGE ENCRYPTED FILE-----\n";
const SEAL_KEY_ID = "kore-vps-static-seal-1";
const TOKEN = ["hvs", "fake-client-token"].join(".");
const JWT = ["fake", "service-account-jwt"].join(".");
const OBJECT = "vps/openbao/openbao/raft/2026-11-23T04-05-06Z.snap.age";
const MANIFEST = `${OBJECT}.manifest.json`;

const job: OpenBaoSnapshotJob = {
  environment: "vps",
  namespace: "openbao",
  cluster: "openbao",
  kind: "off-host",
  recipients: RECIPIENTS,
  sealKeyId: SEAL_KEY_ID,
  now: NOW,
};

function scriptedOpenBao() {
  const login = vi.fn(async () => TOKEN);
  const snapshot = vi.fn(async () => SNAPSHOT);
  const version = vi.fn(async () => "2.7.3");
  const client: OpenBaoClient = { login, snapshot, version };
  return { client, login, snapshot };
}

function scriptedDeps() {
  const runner = {
    run: vi.fn(async () => ({ stdout: ARMORED, stderr: "", code: 0 })),
  };
  const store = {
    put: vi.fn(async () => undefined),
    list: vi.fn(async () => []),
  };
  const record = vi.fn(async () => undefined);
  const scripted = scriptedOpenBao();
  const deps: OpenBaoSnapshotDeps = {
    openbao: scripted.client,
    readJwt: vi.fn(async () => JWT),
    runner: runner as unknown as Runner,
    store,
    record,
  };
  return {
    deps,
    runner,
    store,
    record,
    login: scripted.login,
    snapshot: scripted.snapshot,
  };
}

test("the job logs in with its token as the snapshot role, then reads the snapshot with the token that login returns", async () => {
  const { deps, login, snapshot } = scriptedDeps();
  await runOpenBaoSnapshot(deps, job);
  expect(login).toHaveBeenCalledWith(JWT, "kore-openbao-snapshot");
  expect(snapshot).toHaveBeenCalledWith(TOKEN);
});

test("the snapshot reaches age as bytes for both recipients, and only the armored text is stored", async () => {
  const { deps, runner, store } = scriptedDeps();
  await runOpenBaoSnapshot(deps, job);
  expect(runner.run).toHaveBeenCalledWith(
    "age",
    ["--armor", "--recipient", VPS, "--recipient", RECOVERY],
    { capture: true, inputBytes: SNAPSHOT },
  );
  expect(store.put).toHaveBeenNthCalledWith(
    1,
    OBJECT,
    Buffer.from(ARMORED),
    "application/octet-stream",
  );
});

test("the manifest follows its object, and names the server version, the seal key id and the digest of the stored text", async () => {
  const { deps, store } = scriptedDeps();
  await runOpenBaoSnapshot(deps, job);
  const manifest = {
    version: 1,
    environment: "vps",
    createdAt: "2026-11-23T04:05:06.000Z",
    recipient: RECIPIENTS.join(","),
    contents: {
      kind: "openbao-raft-snapshot",
      namespace: "openbao",
      cluster: "openbao",
      database: "raft",
      format: "raft-snapshot",
    },
    artifact: {
      file: "2026-11-23T04-05-06Z.snap.age",
      sha256: sha256(ARMORED),
      bytes: Buffer.byteLength(ARMORED),
    },
    target: { kind: "off-host" },
    recipients: RECIPIENTS,
    dump: { tool: "bao", version: "2.7.3" },
    sealKeyId: SEAL_KEY_ID,
  };
  expect(store.put).toHaveBeenNthCalledWith(
    2,
    MANIFEST,
    Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`),
    "application/json",
  );
});

test("the freshness record is written after the object and its manifest, and the run names both", async () => {
  const { deps, store, record } = scriptedDeps();
  await expect(runOpenBaoSnapshot(deps, job)).resolves.toEqual({
    object: OBJECT,
    manifest: MANIFEST,
  });
  expect(record.mock.invocationCallOrder[0]).toBeGreaterThan(
    store.put.mock.invocationCallOrder[1]!,
  );
});

test("an empty snapshot is refused before anything is encrypted or stored, and the message names the role's read path", async () => {
  const { deps, runner, store } = scriptedDeps();
  deps.openbao.snapshot = vi.fn(async () => Buffer.alloc(0));
  await expect(runOpenBaoSnapshot(deps, job)).rejects.toThrow(
    "OpenBao returned an empty snapshot, so nothing was encrypted or stored; check that the snapshot role may read sys/storage/raft/snapshot",
  );
  expect(runner.run).not.toHaveBeenCalled();
  expect(store.put).not.toHaveBeenCalled();
});

test("a snapshot that is not a complete archive is refused before anything is encrypted or stored", async () => {
  const { deps, runner, store } = scriptedDeps();
  deps.openbao.snapshot = vi.fn(async () => Buffer.from("cut short"));
  await expect(runOpenBaoSnapshot(deps, job)).rejects.toThrow(
    "OpenBao returned a snapshot that is not a complete gzip stream, so nothing was encrypted or stored",
  );
  expect(runner.run).not.toHaveBeenCalled();
  expect(store.put).not.toHaveBeenCalled();
});

test("age output that is not an armored file is refused before anything is stored", async () => {
  const { deps, runner, store } = scriptedDeps();
  vi.mocked(runner.run).mockResolvedValueOnce({
    stdout: "not armored",
    stderr: "",
    code: 0,
  });
  await expect(runOpenBaoSnapshot(deps, job)).rejects.toThrow(
    "age did not return an armored age file, so nothing was stored",
  );
  expect(store.put).not.toHaveBeenCalled();
});

test("a refused login stops the run before the snapshot is read, and nothing is stored", async () => {
  const { deps, store, snapshot } = scriptedDeps();
  deps.openbao.login = vi.fn(async () => {
    throw new Error("OpenBao refused the login");
  });
  await expect(runOpenBaoSnapshot(deps, job)).rejects.toThrow(
    "OpenBao refused the login",
  );
  expect(snapshot).not.toHaveBeenCalled();
  expect(store.put).not.toHaveBeenCalled();
});

test("a job with a recipient that is not a public age key is refused before anything is read", async () => {
  const { deps, login } = scriptedDeps();
  await expect(
    runOpenBaoSnapshot(deps, { ...job, recipients: [VPS, "age1short"] }),
  ).rejects.toThrow('"age1short" is not a valid age recipient');
  expect(login).not.toHaveBeenCalled();
});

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
