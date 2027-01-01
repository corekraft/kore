import type { Runner } from "../runtime/index.js";
import { backupStamp, openbaoSnapshotObject } from "./backup-layout.js";
import type { BackupTargetKind } from "./backup-manifest.js";
import {
  buildOpenBaoSnapshotManifest,
  type OpenBaoSnapshotManifest,
} from "./backup-openbao-manifest.js";
import { openbaoSnapshotRole } from "./backup-records.js";
import { encryptSnapshot } from "./backup-openbao-encrypt.js";
import { backupRecipients } from "./backup-recipients.js";
import type { ObjectStore } from "./backup-s3.js";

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
  cronJob: string;
  snapshotJob: string;
}

export function refuseForeignSnapshotJob(
  snapshotJob: string,
  cronJob: string,
): void {
  const prefix = `${cronJob}-`;
  const suffix = snapshotJob.slice(prefix.length);
  if (
    snapshotJob.startsWith(prefix) &&
    suffix !== "" &&
    /^[0-9]+$/.test(suffix)
  ) {
    return;
  }
  throw new Error(
    `${JSON.stringify(snapshotJob)} is not a Job of the CronJob ${cronJob}, so nothing was read: a Job of that CronJob is named ${cronJob}-<digits>. Run the snapshot from its CronJob, not by hand, and check that the pod has the label batch.kubernetes.io/job-name`,
  );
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

export async function runOpenBaoSnapshot(
  deps: OpenBaoSnapshotDeps,
  job: OpenBaoSnapshotJob,
): Promise<OpenBaoSnapshotOutcome> {
  refuseForeignSnapshotJob(job.snapshotJob, job.cronJob);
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
      "OpenBao's Raft snapshot read returned an empty snapshot; check that the snapshot role may read sys/storage/raft/snapshot, then run the snapshot again; the job stored nothing",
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
    snapshotJob: job.snapshotJob,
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

const NEXT_STEP =
  "check KORE_OPENBAO_ADDR, that the OpenBao pod runs, and that the job's NetworkPolicy allows its port";
const ANSWER_STEP =
  "check that KORE_OPENBAO_ADDR points at OpenBao and that no proxy answers for it, then run the snapshot again";
const STORED = "the job stored nothing";

function causeOf(error: unknown, secrets: readonly string[]): string {
  const inner = innerMessage(error);
  return secrets
    .reduce((text, secret) => text.split(secret).join("<redacted>"), inner)
    .replace(/\s*\n\s*/g, " ");
}

function innerMessage(error: unknown): string {
  if (!(error instanceof Error)) {
    return String(error);
  }
  return error.cause instanceof Error ? error.cause.message : error.message;
}

function cutError(
  address: string,
  step: string,
  error: unknown,
  secrets: readonly string[],
): Error {
  return new Error(
    `OpenBao's answer to the ${step} at ${address} was cut (${causeOf(error, secrets)}); ${NEXT_STEP}; ${STORED}`,
  );
}

function answersFrom(address: string) {
  return {
    async reach(
      call: () => Promise<Response>,
      step: string,
      secrets: readonly string[] = [],
    ): Promise<Response> {
      try {
        return await call();
      } catch (error) {
        if (error instanceof Error && error.name === "OpenBaoCaFileError") {
          throw error;
        }
        throw new Error(
          `OpenBao did not answer the ${step} at ${address} (${causeOf(error, secrets)}); ${NEXT_STEP}; ${STORED}`,
        );
      }
    },
    async json(response: Response, step: string): Promise<unknown> {
      try {
        return await response.json();
      } catch (error) {
        if (error instanceof SyntaxError) {
          throw new Error(
            `OpenBao's answer to the ${step} at ${address} is not JSON; ${ANSWER_STEP}; ${STORED}`,
          );
        }
        throw cutError(address, step, error, []);
      }
    },
    async bytes(
      response: Response,
      step: string,
      secrets: readonly string[],
    ): Promise<Buffer> {
      try {
        return Buffer.from(await response.arrayBuffer());
      } catch (error) {
        throw cutError(address, step, error, secrets);
      }
    },
  };
}

function clientTokenOf(body: unknown, role: string): string {
  const token = (body as { auth?: { client_token?: unknown } }).auth
    ?.client_token;
  if (typeof token !== "string" || token === "") {
    throw new Error(
      `OpenBao answered the Kubernetes login as ${role} with no client token; ${ANSWER_STEP}; ${STORED}`,
    );
  }
  return token;
}

function versionOf(body: unknown): string {
  const version = (body as { version?: unknown }).version;
  if (typeof version !== "string" || version === "") {
    throw new Error(
      `OpenBao's seal status read names no version; ${ANSWER_STEP}; ${STORED}`,
    );
  }
  return version;
}

export function openbaoClient(
  address: string,
  fetchFn: Fetch = fetch,
): OpenBaoClient {
  const root = address.replace(/\/+$/, "");
  const base = `${root}/v1`;
  const answers = answersFrom(root);
  return {
    async login(jwt, role) {
      const response = await answers.reach(
        () =>
          fetchFn(`${base}/auth/kubernetes/login`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ jwt, role }),
            redirect: "error",
          }),
        "Kubernetes login",
        [jwt],
      );
      if (!response.ok) {
        throw new Error(
          `OpenBao refused the Kubernetes login as ${role} (HTTP ${response.status}); check that the role exists and is bound to the ServiceAccount of this job; ${STORED}`,
        );
      }
      return clientTokenOf(
        await answers.json(response, "Kubernetes login"),
        role,
      );
    },
    async snapshot(token) {
      const response = await answers.reach(
        () =>
          fetchFn(`${base}/sys/storage/raft/snapshot`, {
            headers: { "X-Vault-Token": token },
            redirect: "error",
          }),
        "Raft snapshot read",
        [token],
      );
      if (!response.ok) {
        throw new Error(
          `OpenBao refused the Raft snapshot read (HTTP ${response.status}); check that the snapshot role may read sys/storage/raft/snapshot, then run the snapshot again; ${STORED}`,
        );
      }
      return answers.bytes(response, "Raft snapshot read", [token]);
    },
    async version() {
      const response = await answers.reach(
        () => fetchFn(`${base}/sys/seal-status`, { redirect: "error" }),
        "seal status read",
      );
      if (!response.ok) {
        throw new Error(
          `OpenBao refused the seal status read (HTTP ${response.status}); check that the OpenBao pod is ready and unsealed, then run the snapshot again; ${STORED}`,
        );
      }
      return versionOf(await answers.json(response, "seal status read"));
    },
  };
}
