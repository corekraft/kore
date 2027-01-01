import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, expect, test } from "vitest";

const repository = fileURLToPath(new URL("../../../../", import.meta.url));
const scanScript = join(repository, ".github/scripts/scan-release-image.sh");
const reference = "ghcr.io/corekraft/kore/reference:v1";

let runnerTemp: string | undefined;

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

afterEach(() => {
  if (runnerTemp) {
    rmSync(runnerTemp, { recursive: true, force: true });
  }
  runnerTemp = undefined;
});

test.each([
  { state: "unset", toolPath: {} },
  { state: "empty", toolPath: { IMAGE_SCAN_PATH: "" } },
])(
  "names the cause tool missing and exits 1 when IMAGE_SCAN_PATH is $state",
  ({ toolPath }) => {
    runnerTemp = mkdtempSync(join(tmpdir(), "scan-release-image-"));
    const result = spawnSync("bash", [scanScript, "reference", reference], {
      cwd: repository,
      encoding: "utf8",
      env: cleanGitEnv({
        PATH: process.env.PATH || "",
        RUNNER_TEMP: runnerTemp,
        ...toolPath,
      }),
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toBe(
      "Read the log of the step that installs Node, Syft and Grype, set IMAGE_SCAN_PATH to their folders, then scan again.\n",
    );
    expect(result.stdout).toBe(
      [
        "Mode: audit. Nothing is refused.",
        "Database: not read.",
        "reference: scan failed: tool missing",
        "",
      ].join("\n"),
    );
    expect(
      readFileSync(
        join(runnerTemp, "image-scan", "reference.database.json"),
        "utf8",
      ),
    ).toBe('{"target":"reference","database":{"cause":"tool missing"}}\n');
  },
);
