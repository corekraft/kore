import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, vi } from "vitest";
import { COMMANDS } from "../src/testing/index.js";
import { SIGNATURE_SUFFIX, signatureFor } from "./backup-restore-fixtures.js";

export const IDENTITY = "/keys/controller.txt";
export const STAMP = "2026-11-23T04-05-06Z.sql.age";
export const OBJECT = `vps/golden-path/pg-main/app/${STAMP}`;
export const MANIFEST_KEY = `${OBJECT}.manifest.json`;
export const CIPHER = "-----BEGIN AGE ENCRYPTED FILE-----\nabc\n";
export const PLAIN = "CREATE TABLE t (id int);\n";
const READ = {
  AWS_ACCESS_KEY_ID: "AKIA-READ-EXAMPLE",
  AWS_SECRET_ACCESS_KEY: "read-secret-EXAMPLE",
};

export const MANIFEST = {
  version: 1,
  environment: "vps",
  createdAt: "2026-11-23T04:05:06.000Z",
  recipient: "age1vps",
  contents: {
    kind: "cnpg-database",
    namespace: "golden-path",
    cluster: "pg-main",
    database: "app",
    format: "pg_dump-plain",
  },
  artifact: {
    file: STAMP,
    sha256: createHash("sha256").update(CIPHER).digest("hex"),
    bytes: Buffer.byteLength(CIPHER),
  },
  target: { kind: "interim" },
  recipients: ["age1vps"],
  dump: { tool: "pg_dump", version: "18.1", postgresMajor: 17 },
};

export interface Call {
  command: string;
  args: readonly string[];
  input?: string | undefined;
}

export interface World {
  versionNum: number;
  databaseExists: boolean;
  tables: number;
}

export interface RestoreHarness {
  calls: Call[];
  output: string[];
  world: World;
  stubTarget: (stored: Record<string, string>) => ReturnType<typeof vi.fn>;
  restore: (
    flags: Record<string, string | boolean>,
    features?: Record<string, boolean>,
  ) => Promise<number>;
  callsTo: (command: string) => Call[];
  load: () => Call | undefined;
}

export function storedBackup(
  manifest: object = MANIFEST,
): Record<string, string> {
  return { [OBJECT]: CIPHER, [MANIFEST_KEY]: JSON.stringify(manifest) };
}

export function signedBackup(
  manifest: object = MANIFEST,
): Record<string, string> {
  const stored = storedBackup(manifest);
  return {
    ...stored,
    [`${MANIFEST_KEY}${SIGNATURE_SUFFIX}`]: signatureFor(stored[MANIFEST_KEY]!),
  };
}

function listingOf(stored: Record<string, string>, prefix: string): string {
  const entries = Object.entries(stored)
    .filter(([key]) => key.startsWith(prefix))
    .map(
      ([key, body]) =>
        `<Contents><Key>${key}</Key><Size>${Buffer.byteLength(body)}</Size></Contents>`,
    )
    .join("");
  return `<?xml version="1.0" encoding="UTF-8"?><ListBucketResult><IsTruncated>false</IsTruncated>${entries}</ListBucketResult>`;
}

function ok(stdout: string) {
  return { stdout, stderr: "", code: 0 };
}

function documentJson(name: string, namespace: string, values: object) {
  return JSON.stringify({
    apiVersion: "v1",
    kind: "Secret",
    metadata: { name, namespace },
    type: "Opaque",
    stringData: values,
  });
}

function sqlOf(args: readonly string[]): string | undefined {
  const at = args.indexOf("--command");
  return at === -1 ? undefined : args[at + 1];
}

function kubectl(args: readonly string[], world: World): string {
  if (args.includes("cluster.postgresql.cnpg.io")) {
    return "pg-main pg-main-1\n";
  }
  const sql = sqlOf(args) ?? "";
  if (sql.includes("server_version_num")) {
    return `${world.versionNum}\n`;
  }
  if (sql.includes("FROM pg_database")) {
    return world.databaseExists ? "1\n" : "0\n";
  }
  if (sql.includes("information_schema.tables")) {
    return `${world.tables}\n`;
  }
  return "";
}

function documents(controllerRoot: string): Record<string, string> {
  return {
    [join(
      controllerRoot,
      "infra/environments/vps/controller-secrets/backup-write-read.enc.yaml",
    )]: documentJson("backup-write-read", "kore-backup", READ),
  };
}

function repository(root: string, features: Record<string, boolean>) {
  return {
    root,
    environment: {
      name: "vps",
      provider: "managed",
      kubeContext: "kore-vps",
      features,
      backup: {
        target: {
          endpoint: "https://s3.example.com",
          bucket: "backups",
          region: "eu-west-1",
          pathStyle: true,
          kind: "interim",
          credentials: { secret: "backup-write" },
        },
        retention: { daily: 14 },
        schedule: "02:00",
      },
    },
  };
}

function scriptedRunner(harness: RestoreHarness, rootOf: () => string) {
  return {
    run: async (
      command: string,
      args: readonly string[],
      options?: { input?: string },
    ) => {
      harness.calls.push({ command, args, input: options?.input });
      if (command === "sops") {
        const text = documents(rootOf())[args.at(-1) ?? ""];
        if (text === undefined) {
          throw new Error("no such document");
        }
        return ok(text);
      }
      if (command === "age") {
        if (options?.input !== CIPHER || !args.includes(IDENTITY)) {
          throw new Error("age: no identity matched the ciphertext");
        }
        return ok(PLAIN);
      }
      if (command === "kubectl") {
        return ok(kubectl(args, harness.world));
      }
      return ok("");
    },
  };
}

async function runRestore(
  harness: RestoreHarness,
  rootOf: () => string,
  flags: Record<string, string | boolean>,
  features: Record<string, boolean>,
): Promise<number> {
  const runner = scriptedRunner(harness, rootOf);
  const context = {
    command: "data",
    action: "restore",
    parsed: { positional: [], flags: new Map(Object.entries(flags)) },
    repository: repository(rootOf(), features),
    environmentName: "vps",
    runner,
    json: true,
    mutate: async (
      _label: string,
      work: (runner: unknown) => Promise<number>,
    ) => await work(runner),
  } as never;
  return await COMMANDS.get("data")!.run(context);
}

function stubTarget(harness: RestoreHarness, stored: Record<string, string>) {
  const fetch = vi.fn(async (url: string | URL) => {
    const address = new URL(String(url));
    if (address.searchParams.has("list-type")) {
      const prefix = address.searchParams.get("prefix") ?? "";
      harness.calls.push({ command: "LIST", args: [prefix] });
      return new Response(listingOf(stored, prefix), { status: 200 });
    }
    const key = decodeURIComponent(
      address.pathname.replace(/^\/backups\//, ""),
    );
    harness.calls.push({ command: "GET", args: [key] });
    const body = stored[key];
    return body === undefined
      ? new Response("NoSuchKey", { status: 404 })
      : new Response(body, { status: 200 });
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

function perTestScaffolding(harness: RestoreHarness): () => string {
  let root = "";
  let stdinIsTTY: PropertyDescriptor | undefined;
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "kore-restore-"));
    await mkdir(join(root, "infra/environments/vps/controller-secrets"), {
      recursive: true,
    });
    harness.calls = [];
    harness.output = [];
    harness.world = { versionNum: 170004, databaseExists: true, tables: 0 };
    stdinIsTTY = Object.getOwnPropertyDescriptor(process.stdin, "isTTY");
    Object.defineProperty(process.stdin, "isTTY", {
      value: false,
      configurable: true,
    });
    vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
      harness.output.push(String(chunk));
      return true;
    });
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    delete process.env["KUBERNETES_SERVICE_HOST"];
    if (stdinIsTTY === undefined) {
      delete (process.stdin as { isTTY?: boolean }).isTTY;
    } else {
      Object.defineProperty(process.stdin, "isTTY", stdinIsTTY);
    }
    await rm(root, { recursive: true, force: true });
  });
  return () => root;
}

export function useRestoreHarness(): RestoreHarness {
  const harness: RestoreHarness = {
    calls: [],
    output: [],
    world: { versionNum: 170004, databaseExists: true, tables: 0 },
    stubTarget: (stored) => stubTarget(harness, stored),
    restore: async (flags, features = { "database-backups": true }) =>
      await runRestore(harness, rootOf, flags, features),
    callsTo: (command) =>
      harness.calls.filter((call) => call.command === command),
    load: () =>
      harness.calls.find(
        (call) =>
          call.command === "kubectl" &&
          call.args.includes("--single-transaction"),
      ),
  };
  const rootOf = perTestScaffolding(harness);
  return harness;
}
