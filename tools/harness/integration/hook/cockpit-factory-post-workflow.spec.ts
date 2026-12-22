import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import {
  removeStepRoots,
  runStep,
  type StepRun,
} from "./app-images-workflow-support.js";

afterEach(removeStepRoots);

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const WORKFLOW = readFileSync(
  join(repo, ".github/workflows/cockpit-factory-post.yml"),
  "utf8",
);
const SNAPSHOT = "https://undercurrent.example/api/cockpit/snapshot";
const FLAG_OFF =
  "Turn the flag undercurrent.cockpit-factory off in infra/environments/nonprod/flags/undercurrent.json.";

const SIGN_IN =
  "That hides only the factory block, so also restore sign-in: check golden-path-signin in infra/environments/nonprod/environment.yaml and the sign-in settings of the running BFF.";

const curl = `printf '%s\\n' "$@" > "$(dirname "$0")/../curl-args"
printf '%s' "$STUB_STATUS"
exit "$STUB_EXIT"`;

function read(status: string, curlExit = 0): StepRun {
  return runStep(WORKFLOW, "Read the snapshot with no session", {
    env: (root) => ({
      COCKPIT_SNAPSHOT_URL: SNAPSHOT,
      STUB_STATUS: status,
      STUB_EXIT: String(curlExit),
      BASH_ENV: join(root, "errexit"),
    }),
    stubs: { curl },
    setup: (root) => {
      writeFileSync(join(root, "errexit"), "set -e\n");
    },
  });
}

describe("the factory post reads the snapshot with no session", () => {
  it("sends one plain GET with no header, cookie or token, follows no redirect and drops the body", () => {
    const sent = readFileSync(join(read("302").root, "curl-args"), "utf8");

    expect(sent.trimEnd().split("\n")).toEqual([
      "-sS",
      "-o",
      "/dev/null",
      "-w",
      "%{http_code}",
      "--max-time",
      "30",
      SNAPSHOT,
    ]);
  });

  it.each(["302", "401"])("passes when the read is refused with %s", (code) => {
    const result = read(code);

    expect(result.status).toBe(0);
    expect(result.stdout).toBe(
      `The snapshot read with no session answered with status ${code}.\n`,
    );
  });

  it.each([0, 18])(
    "fails a 200, says to turn the flag off and to restore sign-in, when curl exits %i",
    (curlExit) => {
      const result = read("200", curlExit);

      expect(result.status).toBe(1);
      expect(result.stdout).toContain(`${FLAG_OFF} ${SIGN_IN}`);
    },
  );

  it.each(["204", "307", "403", "404", "500", "503"])(
    "fails %s as unknown and asks for a new post, not a rerun",
    (code) => {
      const result = read(code);

      expect(result.status).toBe(1);
      expect(result.stdout).toContain(`answered with status ${code}.`);
      expect(result.stdout).toContain("The result is unknown:");
      expect(result.stdout).toContain("harness cockpit factory-publish");
      expect(result.stdout).not.toMatch(/rerun|Turn the flag/i);
    },
  );

  it.each([
    ["000", 7],
    ["", 127],
  ])(
    "fails as unknown when no status came back, printed %j with curl exit %i",
    (printed, curlExit) => {
      const result = read(printed, curlExit);

      expect(result.status).toBe(1);
      expect(result.stdout).toContain(
        `The result is unknown: no status came back from ${SNAPSHOT}.`,
      );
      expect(result.stdout).toContain("harness cockpit factory-publish");
      expect(result.stdout).not.toMatch(/rerun|answered with status/i);
    },
  );
});
