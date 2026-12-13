import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  removeStepRoots,
  runStep,
  text,
} from "./app-images-workflow-support.js";
import type { StepRun } from "./app-images-workflow-support.js";

afterEach(removeStepRoots);

const READ =
  "Read the identity-source value from the vps overlay at the platform commit the caller pinned";
const EVAL =
  "Evaluate each image; a failing eval stops the run before any signature";
const OVERLAY = "infra/environments/vps/environment.yaml";
const KEY = "app-eval-identity-source";
const DIGEST = `sha256:${"a".repeat(64)}`;
const REF = "ghcr.io/corekraft/kore/api";

const overlay = (features: unknown): string =>
  JSON.stringify({ name: "vps", features });

function readOverlay(body: string, write: (path: string) => void): StepRun {
  return runStep(body, READ, {
    env: (root) => ({ GITHUB_OUTPUT: join(root, "github-output") }),
    setup: (root) => {
      const path = join(root, OVERLAY);
      mkdirSync(dirname(path), { recursive: true });
      write(path);
    },
  });
}

function outputOf(result: StepRun): string {
  const file = join(result.root, "github-output");
  return existsSync(file) ? readFileSync(file, "utf8") : "";
}

function evalRun(body: string, identitySource: string): StepRun {
  return runStep(body, EVAL, {
    env: (root) => ({
      OUT: join(root, "out"),
      REGISTRY: "ghcr.io",
      SHA: "0123456789abcdef0123456789abcdef01234567",
      BASE: "1".repeat(40),
      APP: join(root, "app"),
      KORE: join(root, "kore.js"),
      PLAINTEXT_SCAN: "false",
      IDENTITY_SOURCE: identitySource,
    }),
    stubs: {
      docker: `echo "manifest unknown" >&2; exit 1`,
      mise: `echo "mise $*" >> "$(dirname "$0")/../calls"`,
    },
    setup: (root) => {
      mkdirSync(join(root, "out"));
      writeFileSync(
        join(root, "out", "plan.json"),
        JSON.stringify({ version: "1.2.3", migrations: false, images: [] }),
      );
      writeFileSync(
        join(root, "out", "candidates.ndjson"),
        `${JSON.stringify({ name: "api", ref: REF, digest: DIGEST, carriesPlan: false })}\n`,
      );
    },
  });
}

function evalCalls(result: StepRun): string[] {
  const file = join(result.root, "calls");
  return existsSync(file)
    ? readFileSync(file, "utf8").trimEnd().split("\n")
    : [];
}

describe("the app-images read of the identity-source value", () => {
  it("hands the value to the eval step through a step output", async () => {
    const body = await text();
    expect(body).toContain(
      "IDENTITY_SOURCE: ${{ steps.identity.outputs.identity_source }}",
    );
  });

  it.each(["true", "false"])(
    "writes %s as the output when the overlay holds that boolean",
    async (word) => {
      const result = readOverlay(await text(), (path) =>
        writeFileSync(path, overlay({ [KEY]: word === "true" })),
      );
      expect(result.status).toBe(0);
      expect(outputOf(result)).toBe(`identity_source=${word}\n`);
    },
  );

  it.each([
    ["the file is missing", () => undefined],
    [
      "the key is missing from features",
      (path: string) => writeFileSync(path, overlay({})),
    ],
    [
      "the key is the string true",
      (path: string) => writeFileSync(path, overlay({ [KEY]: "true" })),
    ],
  ])("exits 1 and names the fix when %s", async (_case, write) => {
    const result = readOverlay(await text(), write);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(OVERLAY);
    expect(result.stderr).toContain(KEY);
    expect(result.stderr).toContain("true or false");
    expect(result.stderr).toContain("rerun the workflow");
    expect(outputOf(result)).toBe("");
  });
});

describe("the app-images eval step adds --identity-source only when the vps value is true", () => {
  it("passes --identity-source to kore eval when the value is true", async () => {
    const result = evalRun(await text(), "true");
    expect(result.status).toBe(0);
    expect(evalCalls(result)).toEqual([
      expect.stringContaining("--identity-source"),
    ]);
  });

  it.each(["false", ""])(
    "passes no --identity-source to kore eval when the value is %j",
    async (value) => {
      const result = evalRun(await text(), value);
      expect(result.status).toBe(0);
      expect(evalCalls(result).join("\n")).not.toContain("--identity-source");
    },
  );
});
