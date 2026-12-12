import { spawnSync } from "node:child_process";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach } from "vitest";
import {
  appDigest,
  appIdentity,
  cosignStub,
  dockerStub,
  ghStub,
  identity,
  miseStub,
  registry,
  repo,
  script,
  sha,
} from "./app-images-verify-support.js";

export interface SetupOptions {
  resolves?: string[];
  signed?: string[];
  cosignBroken?: string[];
  cosignMismatch?: string[];
  refusalTexts?: Record<string, string>;
  attestationMissing?: string[];
  pushed?: string[];
  logUnreadable?: boolean;
  skippedJob?: boolean;
}

let dir: string;
let bin: string;
let log: string;

function stub(name: string, lines: string[]): void {
  const path = join(bin, name);
  writeFileSync(path, `${lines.join("\n")}\n`);
  chmodSync(path, 0o755);
}

function list(name: string, items: string[] = []): void {
  writeFileSync(join(dir, name), `${items.join("\n")}\n`);
}

export function breakDocker(ref: string): void {
  writeFileSync(join(dir, "docker-broken"), `${ref}\n`);
}

export function setup(options: SetupOptions): void {
  const jobs = [
    {
      id: 11,
      name: "app-images / sign",
      status: "completed",
      conclusion: "failure",
    },
    { id: 12, name: "verify", status: "in_progress", conclusion: null },
  ];
  if (options.skippedJob === true) {
    jobs.push({
      id: 13,
      name: "app-signed",
      status: "completed",
      conclusion: "skipped",
    });
  }
  writeFileSync(join(dir, "jobs.json"), `${JSON.stringify({ jobs })}\n`);
  list("resolves", options.resolves);
  list("signed", options.signed);
  list("cosign-broken", options.cosignBroken);
  list("cosign-mismatch", options.cosignMismatch);
  list(
    "refusal-text",
    Object.entries(options.refusalTexts ?? {}).map(
      ([key, text]) => `${key}\t${text}`,
    ),
  );
  list("attestation-missing", options.attestationMissing);
  writeFileSync(
    join(dir, "sign.log"),
    (options.pushed ?? [])
      .map((line) => `app-images / build\t2026-12-07T00:00:00Z\t${line}\n`)
      .join(""),
  );
  if (options.logUnreadable) {
    writeFileSync(join(dir, "log-unreadable"), "");
  }
}

function cleanGitEnv(
  env: Readonly<Record<string, string | undefined>>,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(env).filter(
      (entry): entry is [string, string] =>
        entry[1] !== undefined && !entry[0].startsWith("GIT_"),
    ),
  );
}

export function verify(needs = "failure", appEnv: Record<string, string> = {}) {
  const path = `${bin}:${process.env["PATH"] ?? ""}`;
  return spawnSync("bash", [script], {
    encoding: "utf8",
    env: cleanGitEnv({
      PATH: path,
      STUB_DIR: dir,
      STUB_LOG: log,
      NEEDS_RESULT: needs,
      REGISTRY: registry,
      REPO: repo,
      SHA: sha,
      IDENTITY: identity,
      APP_SIGNED_DIGEST: appDigest,
      APP_IDENTITY: appIdentity,
      RUN_ID: "7",
      GH_TOKEN: "not-a-real-token",
      APP: join(dir, "app"),
      PLATFORM: join(dir, "platform"),
      ...appEnv,
    }),
  });
}

export function calls(): string[] {
  return readFileSync(log, "utf8").split("\n").filter(Boolean);
}

export function useSandbox(): void {
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "app-images-verify-"));
    bin = join(dir, "bin");
    mkdirSync(bin);
    mkdirSync(join(dir, "app"));
    mkdirSync(join(dir, "platform"));
    writeFileSync(join(dir, "app", "VERSION"), "1.2.3\n");
    writeFileSync(
      join(dir, "app", "images.json"),
      '[{"name":"web"},{"name":"api"}]\n',
    );
    log = join(dir, "calls.log");
    stub("docker", dockerStub);
    writeFileSync(join(dir, "docker-broken"), "");
    stub("cosign", cosignStub);
    stub("mise", miseStub);
    stub("gh", ghStub);
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });
}
