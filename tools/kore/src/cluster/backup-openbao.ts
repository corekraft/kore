import type { Runner } from "../runtime/index.js";
import { backupStamp, openbaoSnapshotObject } from "./backup-layout.js";
import type { BackupTargetKind } from "./backup-manifest.js";
import {
  buildOpenBaoSnapshotManifest,
  type OpenBaoSnapshotManifest,
} from "./backup-openbao-manifest.js";
import { openbaoSnapshotRole } from "./backup-records.js";
import { backupRecipients } from "./backup-recipients.js";
import type { ObjectStore } from "./backup-s3.js";
import { ageArguments } from "./export.js";

export const openbaoSnapshotDatabase = "raft";

export interface OpenBaoClient {
  login(jwt: string, role: string): Promise<string>;
  snapshot(token: string): Promise<Buffer>;
  version(): Promise<string>;
}

export interface OpenBaoSnapshotJob {
  environment: string;
  namespace: string;
  cluster: string;
  kind: BackupTargetKind;
  recipients: readonly string[];
  sealKeyId: string;
  now: Date;
}

export interface OpenBaoSnapshotDeps {
  openbao: OpenBaoClient;
  readJwt: () => Promise<string>;
  runner: Runner;
  store: ObjectStore;
  record?: (manifest: OpenBaoSnapshotManifest, body: Buffer) => Promise<void>;
}

export interface OpenBaoSnapshotOutcome {
  object: string;
  manifest: string;
}

type Fetch = typeof globalThis.fetch;

async function encryptSnapshot(
  runner: Runner,
  recipients: readonly string[],
  snapshot: Buffer,
): Promise<string> {
  const result = await runner.run("age", ageArguments(recipients), {
    capture: true,
    inputBytes: snapshot,
  });
  return result.stdout;
}

export async function runOpenBaoSnapshot(
  deps: OpenBaoSnapshotDeps,
  job: OpenBaoSnapshotJob,
): Promise<OpenBaoSnapshotOutcome> {
  const recipients = backupRecipients({
    canary: false,
    recipients: job.recipients,
  });
  const token = await deps.openbao.login(
    await deps.readJwt(),
    openbaoSnapshotRole,
  );
  const snapshot = await deps.openbao.snapshot(token);
  if (snapshot.byteLength === 0) {
    throw new Error(
      "OpenBao returned an empty snapshot, so nothing was encrypted or stored; check that the snapshot role may read sys/storage/raft/snapshot",
    );
  }
  const version = await deps.openbao.version();
  const ciphertext = await encryptSnapshot(deps.runner, recipients, snapshot);
  const names = openbaoSnapshotObject(
    {
      environment: job.environment,
      namespace: job.namespace,
      cluster: job.cluster,
      database: openbaoSnapshotDatabase,
    },
    backupStamp(job.now),
  );
  const manifest = buildOpenBaoSnapshotManifest({
    environment: job.environment,
    createdAt: job.now.toISOString(),
    namespace: job.namespace,
    cluster: job.cluster,
    file: names.file,
    ciphertext,
    kind: job.kind,
    recipients,
    dumpVersion: version,
    sealKeyId: job.sealKeyId,
  });
  const body = Buffer.from(ciphertext);
  await deps.store.put(names.object, body, "application/octet-stream");
  await deps.store.put(
    names.manifest,
    Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`),
    "application/json",
  );
  await deps.record?.(manifest, body);
  return { object: names.object, manifest: names.manifest };
}

export function openbaoClient(
  address: string,
  fetchFn: Fetch = fetch,
): OpenBaoClient {
  const base = `${address.replace(/\/+$/, "")}/v1`;
  return {
    async login(jwt, role) {
      const response = await fetchFn(`${base}/auth/kubernetes/login`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jwt, role }),
        redirect: "error",
      });
      if (!response.ok) {
        throw new Error(
          `OpenBao refused the Kubernetes login as ${role} (HTTP ${response.status}): check that the role exists and is bound to the ServiceAccount of this job; nothing was read`,
        );
      }
      const answer = (await response.json()) as {
        auth?: { client_token?: unknown };
      };
      const token = answer.auth?.client_token;
      if (typeof token !== "string" || token === "") {
        throw new Error(
          `OpenBao answered the login as ${role} with no client token; nothing was read`,
        );
      }
      return token;
    },
    async snapshot(token) {
      const response = await fetchFn(`${base}/sys/storage/raft/snapshot`, {
        headers: { "X-Vault-Token": token },
        redirect: "error",
      });
      if (!response.ok) {
        throw new Error(
          `OpenBao refused the Raft snapshot (HTTP ${response.status}): check that the snapshot role may read sys/storage/raft/snapshot; nothing was encrypted or stored`,
        );
      }
      return Buffer.from(await response.arrayBuffer());
    },
    async version() {
      const response = await fetchFn(`${base}/sys/seal-status`, {
        redirect: "error",
      });
      if (!response.ok) {
        throw new Error(
          `OpenBao did not report its seal status (HTTP ${response.status}), so the snapshot cannot name the server version; nothing was encrypted or stored`,
        );
      }
      const status = (await response.json()) as { version?: unknown };
      if (typeof status.version !== "string" || status.version === "") {
        throw new Error(
          "OpenBao's seal status names no version, so the snapshot cannot name the server version; nothing was encrypted or stored",
        );
      }
      return status.version;
    },
  };
}
