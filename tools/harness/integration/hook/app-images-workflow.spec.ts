// The platform's reusable app-images workflow, read from the repository: its trigger and inputs, its
// pinned actions and builder, the order of its steps (every eval runs before any signature, so a failing
// eval signs nothing), and the signer guard's verdict on it. The refusal cases run the workflow's own step
// scripts under bash in a temporary directory, with stub commands on PATH, so a refusal is observed rather
// than read. The guard's rules are unit-tested in src/hook/workflow-permissions-app-images.spec.ts.
// Plan: infra/plans/2-implementation.md, ADR 0170, #1565.

import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { nodeFileSystem } from "../../src/runtime/index.js";
import { cleanGitEnv } from "../../src/testing/index.js";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const WORKFLOW = join(repo, ".github/workflows/app-images.yml");

const text = (): Promise<string> => nodeFileSystem.readFile(WORKFLOW);

// The run script of one named step, with its indentation removed. A step's script is the contract under
// test, so the refusal cases execute exactly the text the workflow runs.
function stepScript(body: string, name: string): string {
  const lines = body.split("\n");
  const start = lines.indexOf(`      - name: ${name}`);
  if (start < 0) {
    throw new Error(`the workflow has no step named "${name}"`);
  }
  const next = lines.findIndex(
    (line, index) => index > start && line.startsWith("      - name:"),
  );
  const end = next < 0 ? lines.length : next;
  const run = lines.findIndex(
    (line, index) => index > start && index < end && line === "        run: |",
  );
  if (run < 0) {
    throw new Error(`the step "${name}" has no run script`);
  }
  const script: string[] = [];
  for (const line of lines.slice(run + 1, end)) {
    if (line !== "" && !line.startsWith("          ")) {
      break;
    }
    script.push(line.slice(10));
  }
  return script.join("\n");
}

const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

interface StepRun {
  readonly status: number | null;
  readonly stderr: string;
  readonly root: string;
}

// Runs one step's script under bash. Each stub is a shell script placed first on PATH, so the workflow's
// own docker, mise and cosign calls reach the stub, and a stub that records a call leaves a trace in root.
function runStep(
  body: string,
  name: string,
  options: {
    readonly env: (root: string) => Record<string, string>;
    readonly stubs?: Record<string, string>;
    readonly setup?: (root: string) => void;
  },
): StepRun {
  const root = mkdtempSync(join(tmpdir(), "app-images-step-"));
  roots.push(root);
  const bin = join(root, "bin");
  mkdirSync(bin);
  for (const [command, script] of Object.entries(options.stubs ?? {})) {
    const path = join(bin, command);
    writeFileSync(path, `#!/usr/bin/env bash\n${script}\n`);
    chmodSync(path, 0o755);
  }
  options.setup?.(root);
  const scriptPath = join(root, "step.sh");
  writeFileSync(scriptPath, stepScript(body, name));
  const env = cleanGitEnv({
    PATH: `${bin}:${process.env.PATH ?? ""}`,
    HOME: root,
    RUNNER_TEMP: root,
    GITHUB_ENV: join(root, "github-env"),
    ...options.env(root),
  });
  const result = spawnSync("bash", [scriptPath], {
    cwd: root,
    encoding: "utf8",
    env,
  });
  return { status: result.status, stderr: result.stderr, root };
}

const DIGEST = `sha256:${"a".repeat(64)}`;
const SHA = "0123456789abcdef0123456789abcdef01234567";
const REF = "ghcr.io/corekraft/kore/api";
const NO_COMMIT = "1".repeat(40);

describe("the app-images workflow is a reusable workflow with no inputs", () => {
  it("is triggered by workflow_call alone, so a caller pins it by SHA and nothing else runs it", async () => {
    const body = await text();
    expect(body).toMatch(/^on:\n {2}workflow_call:\n/m);
    expect(body).not.toMatch(
      /^ {2}(push|pull_request|pull_request_target|workflow_dispatch|schedule|workflow_run):/m,
    );
  });

  it("declares no inputs or secrets that could disable an eval", async () => {
    expect(await text()).not.toMatch(/^\s*(inputs|secrets):/m);
  });
});

describe("the app-images workflow pins every action and never skips a failure", () => {
  it("pins each action to a full commit SHA", async () => {
    const uses = [...(await text()).matchAll(/uses:\s*\S+@(\S+)/g)].map(
      (m) => m[1],
    );
    expect(uses.length).toBeGreaterThan(0);
    for (const ref of uses) {
      expect(ref).toMatch(/^[0-9a-f]{40}\b/);
    }
  });

  it("pins the BuildKit builder image by version and digest, not by its floating default tag", async () => {
    expect(await text()).toMatch(
      /docker buildx create[\s\S]*?--driver-opt image=moby\/buildkit:v\d+\.\d+\.\d+@sha256:[0-9a-f]{64}\s/,
    );
  });

  it("has no continue-on-error and no always(), which could run a signature past a failed step", async () => {
    const body = await text();
    expect(body).not.toContain("continue-on-error");
    expect(body).not.toContain("always()");
  });
});

describe("the app-images workflow evaluates before it signs, attests and tags", () => {
  it("runs kore eval on the candidates before any cosign sign, attest or tag step", async () => {
    const body = await text();
    const evalAt = body.indexOf('node "$KORE" eval');
    const signAt = body.indexOf("cosign sign");
    const attestAt = body.indexOf("cosign attest");
    const tagAt = body.indexOf("imagetools create --tag");
    expect(evalAt).toBeGreaterThan(0);
    expect(evalAt).toBeLessThan(signAt);
    expect(signAt).toBeLessThan(attestAt);
    expect(attestAt).toBeLessThan(tagAt);
  });

  it("builds each image by digest, with no tag at build time", async () => {
    expect(await text()).toContain("push-by-digest=true");
  });
});

describe("the app-images workflow refuses a step it cannot complete, and signs nothing", () => {
  it("refuses an eval whose push has no base commit, and names the push it needs", async () => {
    const result = runStep(
      await text(),
      "Check that the push has a base commit for the eval",
      {
        env: (root) => ({ APP: join(root, "app"), BASE: NO_COMMIT }),
        setup: (root) => {
          mkdirSync(join(root, "app"));
          spawnSync("git", ["init", "-q", join(root, "app")], {
            env: cleanGitEnv(),
          });
        },
      },
    );
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("github.event.before");
  });

  it("fails closed when an image has other than three attestations, and runs no cosign or mise", async () => {
    const result = runStep(
      await text(),
      "Attest each image with its three predicates",
      {
        env: (root) => ({ OUT: join(root, "out") }),
        stubs: {
          cosign: `echo cosign >> "$(dirname "$0")/../calls"`,
          mise: `echo mise >> "$(dirname "$0")/../calls"`,
        },
        setup: (root) => {
          mkdirSync(join(root, "out"));
          writeFileSync(
            join(root, "out", "candidates.ndjson"),
            `${JSON.stringify({ name: "api", ref: REF, digest: DIGEST })}\n`,
          );
          writeFileSync(
            join(root, "out", "api.eval.json"),
            JSON.stringify({
              attestations: {
                provenance: { predicateType: "x", predicate: {} },
                sbom: { predicateType: "y", predicate: {} },
              },
            }),
          );
        },
      },
    );
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("expected three attestations");
    expect(existsSync(join(result.root, "calls"))).toBe(false);
  });
});

describe("the app-images workflow says what it could not read from the registry, and signs nothing", () => {
  it("names the image and tag it could not inspect, and the fix, when the registry read fails", async () => {
    const result = runStep(
      await text(),
      "Evaluate each image; a failing eval stops the run before any signature",
      {
        env: (root) => ({
          OUT: join(root, "out"),
          REGISTRY: "ghcr.io",
          SHA,
          BASE: NO_COMMIT,
          APP: join(root, "app"),
          KORE: join(root, "kore.js"),
        }),
        stubs: {
          docker: `echo "Error: denied: permission_denied: write_package" >&2; exit 1`,
        },
        setup: (root) => {
          mkdirSync(join(root, "out"));
          writeFileSync(
            join(root, "out", "plan.json"),
            JSON.stringify({ version: "1.2.3", migrations: false, images: [] }),
          );
          writeFileSync(
            join(root, "out", "candidates.ndjson"),
            `${JSON.stringify({ name: "api", ref: REF, digest: DIGEST, carriesPlan: true })}\n`,
          );
        },
      },
    );
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain(`${REF}:1.2.3_0123456789ab`);
    expect(result.stderr).toContain("packages: write");
  });
});
