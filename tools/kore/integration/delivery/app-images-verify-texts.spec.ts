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
import { afterEach, beforeEach, expect, test } from "vitest";
import {
  base,
  cosignStub,
  dockerStub,
  ghStub,
  identity,
  miseStub,
  pushedBoth,
  registry,
  repo,
  script,
  sha,
  tag,
} from "./app-images-verify-support.js";

const callerFile =
  "tools/kore/integration/delivery/fixtures/app-images-caller/app-images.yml";

let dir: string;
let bin: string;

function stub(name: string, lines: string[]): void {
  const path = join(bin, name);
  writeFileSync(path, `${lines.join("\n")}\n`);
  chmodSync(path, 0o755);
}

function verify() {
  return spawnSync("bash", [script], {
    encoding: "utf8",
    env: {
      PATH: `${bin}:${process.env["PATH"] ?? ""}`,
      STUB_DIR: dir,
      STUB_LOG: join(dir, "calls.log"),
      NEEDS_RESULT: "failure",
      REGISTRY: registry,
      REPO: repo,
      SHA: sha,
      IDENTITY: identity,
      RUN_ID: "7",
      GH_TOKEN: "not-a-real-token",
      APP: join(dir, "app"),
      PLATFORM: join(dir, "platform"),
    },
  });
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "app-images-verify-texts-"));
  bin = join(dir, "bin");
  mkdirSync(bin);
  mkdirSync(join(dir, "app"));
  mkdirSync(join(dir, "platform"));
  writeFileSync(join(dir, "app", "VERSION"), "1.2.3\n");
  writeFileSync(
    join(dir, "app", "images.json"),
    '[{"name":"web"},{"name":"api"}]\n',
  );
  writeFileSync(
    join(dir, "jobs.json"),
    '{"jobs":[{"id":11,"name":"app-images / sign","status":"completed","conclusion":"failure"},{"id":12,"name":"verify","status":"in_progress","conclusion":null}]}\n',
  );
  writeFileSync(
    join(dir, "sign.log"),
    pushedBoth()
      .map((line) => `app-images / build\t2026-12-07T00:00:00Z\t${line}\n`)
      .join(""),
  );
  stub("docker", dockerStub);
  stub("cosign", cosignStub);
  stub("mise", miseStub);
  stub("gh", ghStub);
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

test.each([
  ["cannot list the jobs of its run", "jobs-unreadable"],
  ["cannot read the logs of its run", "log-unreadable"],
])(
  "a failed sign job whose verify job %s tells the person to grant the verify job actions: read in the caller file",
  (_name, flag) => {
    writeFileSync(join(dir, flag), "");
    const result = verify();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(
      `grant the verify job actions: read in ${callerFile}`,
    );
    expect(result.stderr).not.toMatch(/in the kore workflow/);
  },
);

test("a registry read that is refused tells the person to grant the verify job packages: read in the caller file", () => {
  writeFileSync(join(dir, "docker-broken"), `${base}/web:${tag}\n`);
  const result = verify();
  expect(result.status).toBe(1);
  expect(result.stderr).toContain(
    `grant the verify job packages: read in ${callerFile}`,
  );
  expect(result.stderr).not.toMatch(/make the registry login/);
});

const caller = readFileSync(
  new URL("./fixtures/app-images-caller/app-images.yml", import.meta.url),
  "utf8",
);
const appSignedJob = caller.slice(
  caller.indexOf("  app-signed:"),
  caller.indexOf("  verify:"),
);

test("the app-signed job runs only after app-images succeeds, so a run whose app-images job fails makes no app signature", () => {
  expect(appSignedJob).toMatch(/^ {4}needs: app-images$/m);
});

test("the verify job waits for the app-signed job and gives it the app digest and the caller's own workflow identity", () => {
  expect(caller).toMatch(/^ {4}needs: \[app-images, app-signed\]$/m);
  expect(caller).toContain(
    "APP_SIGNED_DIGEST: ${{ needs.app-signed.outputs.digest }}",
  );
  expect(caller).toContain(
    "APP_IDENTITY: https://github.com/${{ github.workflow_ref }}",
  );
});

test("the app-signed job holds the permissions it needs and prints no line that the verify job would read as a pushed digest", () => {
  expect(appSignedJob).toMatch(/^ {6}contents: read$/m);
  expect(appSignedJob).toMatch(/^ {6}id-token: write$/m);
  expect(appSignedJob).toMatch(/^ {6}packages: write$/m);
  expect(appSignedJob).toContain("--provenance=false");
  expect(appSignedJob).not.toContain('{"name":');
});
