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
  "Read the plaintext-scan value from the vps overlay at the platform commit the caller pinned";
const EVAL =
  "Evaluate each image; a failing eval stops the run before any signature";
const BUILD = "Push each image tar file by digest, with no tag";
const CHECKOUT = "Check out the platform at the commit the caller pinned";
const OVERLAY = "infra/environments/vps/environment.yaml";
const KEY = "app-repository-plaintext-scan";
const DIGEST = `sha256:${"a".repeat(64)}`;
const SHA = "0123456789abcdef0123456789abcdef01234567";
const NO_COMMIT = "1".repeat(40);
const REF = "ghcr.io/corekraft/kore/api";

const overlay = (features: unknown): string =>
  JSON.stringify({ name: "vps", features });

function stepText(body: string, name: string): string {
  const lines = body.split("\n");
  const start = lines.indexOf(`      - name: ${name}`);
  if (start < 0) {
    throw new Error(`the workflow has no step named "${name}"`);
  }
  const next = lines.findIndex(
    (line, index) => index > start && line.startsWith("      - name:"),
  );
  return lines.slice(start, next < 0 ? lines.length : next).join("\n");
}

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

const FAILING_SCAN_MISE = `echo "mise $*" >> "$(dirname "$0")/../calls"
case "$*" in *--plaintext-scan*) echo '{"scan":"failed"}'; exit 1;; esac`;

function evalRun(
  body: string,
  plaintextScan: string,
  visibility?: "public",
  mise: string = `echo "mise $*" >> "$(dirname "$0")/../calls"`,
): StepRun {
  return runStep(body, EVAL, {
    env: (root) => ({
      OUT: join(root, "out"),
      REGISTRY: "ghcr.io",
      SHA,
      BASES: JSON.stringify({ api: NO_COMMIT }),
      APP: join(root, "app"),
      KORE: join(root, "kore.js"),
      PLAINTEXT_SCAN: plaintextScan,
      N1_RESULT: "success",
    }),
    stubs: {
      docker: `echo "docker $*" >> "$(dirname "$0")/../calls"; echo "manifest unknown" >&2; exit 1`,
      mise,
    },
    setup: (root) => {
      mkdirSync(join(root, "out"));
      writeFileSync(
        join(root, "out", "plan.json"),
        JSON.stringify({ version: "1.2.3", migrations: false, images: [] }),
      );
      writeFileSync(
        join(root, "out", "candidates.ndjson"),
        `${JSON.stringify({ name: "api", ref: REF, digest: DIGEST, carriesPlan: false, visibility })}\n`,
      );
    },
  });
}

function callsOf(result: StepRun): string[] {
  const file = join(result.root, "calls");
  return existsSync(file)
    ? readFileSync(file, "utf8").trimEnd().split("\n")
    : [];
}

describe("the app-images workflow installs the pinned TruffleHog with its other tools", () => {
  it("lists trufflehog beside node and cosign in the mise install, with no version in the workflow", async () => {
    const body = await text();
    expect(body).toMatch(/^ {10}install_args: node cosign trufflehog crane$/m);
    expect(body).not.toMatch(/trufflehog@|3\.99\.7/);
  });
});

describe("the app-images workflow reads the vps overlay before any push", () => {
  it("reads the value in a step after the platform checkout and before build and push", async () => {
    const body = await text();
    const read = stepText(body, READ);
    expect(read).toContain("id: scan");
    expect(read).toContain("working-directory: platform");
    expect(read).toContain(OVERLAY);
    expect(body.indexOf(READ)).toBeGreaterThan(body.indexOf(CHECKOUT));
    expect(body.indexOf(READ)).toBeLessThan(body.indexOf(BUILD));
  });

  it("hands the value to the eval step through a step output and env, with no caller input", async () => {
    const body = await text();
    expect(stepText(body, EVAL)).toContain(
      "PLAINTEXT_SCAN: ${{ steps.scan.outputs.plaintext_scan }}",
    );
    expect(body).not.toMatch(/^\s*(inputs|secrets):/m);
  });
});

describe("the app-images read accepts only a JSON boolean and writes it as the step output", () => {
  it.each([
    ["true", true],
    ["false", false],
  ])(
    "writes %s as the output when the overlay holds that boolean",
    async (word, value) => {
      const result = readOverlay(await text(), (path) =>
        writeFileSync(path, overlay({ [KEY]: value })),
      );
      expect(result.status).toBe(0);
      expect(outputOf(result)).toBe(`plaintext_scan=${word}\n`);
    },
  );

  it.each([
    ["the file is missing", () => undefined],
    [
      "the file is a directory, so it cannot be read",
      (path: string) => mkdirSync(path),
    ],
    [
      "the file is not JSON",
      (path: string) => writeFileSync(path, "{ features: "),
    ],
    ["the file is empty", (path: string) => writeFileSync(path, "")],
    [
      "the features object is missing",
      (path: string) => writeFileSync(path, JSON.stringify({ name: "vps" })),
    ],
    [
      "features is a string",
      (path: string) => writeFileSync(path, JSON.stringify({ features: "x" })),
    ],
    [
      "the key is missing from features",
      (path: string) => writeFileSync(path, overlay({})),
    ],
    [
      "the key is null",
      (path: string) => writeFileSync(path, overlay({ [KEY]: null })),
    ],
    [
      "the key is the string true",
      (path: string) => writeFileSync(path, overlay({ [KEY]: "true" })),
    ],
    [
      "the key is the number 1",
      (path: string) => writeFileSync(path, overlay({ [KEY]: 1 })),
    ],
    [
      "the file holds two JSON values",
      (path: string) => writeFileSync(path, "true\nfalse\n"),
    ],
  ])("exits 1 and writes no output when %s", async (_case, write) => {
    const result = readOverlay(await text(), write);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(OVERLAY);
    expect(result.stderr).toContain(KEY);
    expect(result.stderr).toContain("true or false");
    expect(result.stderr).toContain("on main in corekraft/kore");
    expect(result.stderr).toContain("move the caller's app-images.yml pin");
    expect(result.stderr).toContain("rerun the workflow");
    expect(outputOf(result)).toBe("");
  });
});

describe("the app-images eval step adds --plaintext-scan only when the vps value is true", () => {
  it("passes --plaintext-scan to kore eval when the value is true", async () => {
    const result = evalRun(await text(), "true");
    expect(result.status).toBe(0);
    expect(callsOf(result).filter((call) => call.startsWith("mise"))).toEqual([
      expect.stringContaining("--plaintext-scan"),
    ]);
  });

  it("keeps today's eval arguments, with no scan flag, when the value is false", async () => {
    const result = evalRun(await text(), "false");
    expect(result.status).toBe(0);
    const [mise] = callsOf(result).filter((call) => call.startsWith("mise"));
    expect(mise).not.toContain("--plaintext-scan");
    expect(mise).toMatch(
      /^mise exec -- node \S+ eval \S+ --base \S+ --version \S+ --digest sha256:[0-9a-f]{64} --published \S+ --today \d{4}-\d{2}-\d{2} --n1-result=success$/,
    );
  });

  it.each([
    ["unset", ""],
    ["yes", "yes"],
    ["capitalised True", "True"],
  ])(
    "refuses a value of %s before any registry read or eval, so nothing is signed",
    async (_case, value) => {
      const result = evalRun(await text(), value);
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain(OVERLAY);
      expect(result.stderr).toContain(KEY);
      expect(callsOf(result)).toEqual([]);
    },
  );
});

describe("the app-images eval step always scans a public image", () => {
  it.each(["true", "false"])(
    "passes --plaintext-scan to kore eval for a public image when the vps value is %s",
    async (value) => {
      const result = evalRun(await text(), value, "public");
      expect(result.status).toBe(0);
      expect(callsOf(result).filter((call) => call.startsWith("mise"))).toEqual(
        [expect.stringContaining("--plaintext-scan")],
      );
    },
  );

  it("passes no scan flag for a private image when the vps value is false", async () => {
    const result = evalRun(await text(), "false");
    const [mise] = callsOf(result).filter((call) => call.startsWith("mise"));
    expect(mise).not.toContain("--plaintext-scan");
  });

  it("still refuses a value that is not a boolean for a public image, so nothing is signed", async () => {
    const result = evalRun(await text(), "yes", "public");
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain(KEY);
    expect(callsOf(result)).toEqual([]);
  });

  it("stops the run with a named failure when the scan of a public image fails, before the push step", async () => {
    const body = await text();
    const result = evalRun(body, "false", "public", FAILING_SCAN_MISE);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(
      "api: kore eval failed, so nothing is signed",
    );
    expect(callsOf(result).join("\n")).not.toContain("crane push");
    expect(body.indexOf(EVAL)).toBeLessThan(
      body.indexOf(
        "Push each public image tar file by digest, after kore eval passes",
      ),
    );
  });
});
