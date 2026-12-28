import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cleanGitEnv } from "../ticket-result/git-env-support.js";

const files = new URL(
  "../../../../infra/charts/signin-test-user/files/",
  import.meta.url,
);

const sixLanes = [
  "agent-runtime",
  "identity",
  "lanes",
  "prod-path",
  "secrets",
  "undercurrent",
];

function freshRows(names: string[]): string {
  return JSON.stringify({
    lanes: names.map((name) => ({
      name,
      asOf: new Date().toISOString(),
      blockers: [],
    })),
  });
}

function mountLikeConfigMap(): { dir: string; entry: string } {
  const dir = mkdtempSync(join(tmpdir(), "signin-lane-symlink-"));
  const data = join(dir, "..data");
  mkdirSync(data);
  for (const name of ["lane-check.mjs", "lane-rows.mjs"]) {
    copyFileSync(new URL(name, files), join(data, name));
    symlinkSync(`..data/${name}`, join(dir, name));
  }
  return { dir, entry: join(dir, "lane-check.mjs") };
}

function runThroughSymlink(lanes: string, snapshotText: string) {
  const { dir, entry } = mountLikeConfigMap();
  const snapshot = join(dir, "snapshot.json");
  writeFileSync(snapshot, snapshotText);
  return spawnSync(process.execPath, [entry, snapshot], {
    env: { ...cleanGitEnv(), SIGNIN_LANES: lanes },
    encoding: "utf8",
  });
}

describe("the lane check run through the ConfigMap mount's symlink", () => {
  it("runs its check and exits non-zero when a named lane is missing from the snapshot", () => {
    const result = runThroughSymlink(
      sixLanes.join(","),
      freshRows(sixLanes.filter((name) => name !== "identity")),
    );
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("identity state=missing age=unknown FAIL");
  }, 60_000);

  it("runs its check and exits zero only when it prints a PASS line for each of the six lanes", () => {
    const result = runThroughSymlink(sixLanes.join(","), freshRows(sixLanes));
    expect(result.status).toBe(0);
    const passes = result.stdout
      .split("\n")
      .filter((line) => line.endsWith(" PASS"));
    expect(passes).toHaveLength(6);
  }, 60_000);

  it("exits non-zero with fewer than six names, even when every named lane passes", () => {
    const result = runThroughSymlink(
      sixLanes.slice(0, 5).join(","),
      freshRows(sixLanes),
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("six lanes");
  }, 60_000);

  it("names the read error and its cause when the snapshot path is a directory, and does not call the file missing", () => {
    const { dir, entry } = mountLikeConfigMap();
    const notAFile = join(dir, "snapshot-is-a-directory");
    mkdirSync(notAFile);
    const result = spawnSync(process.execPath, [entry, notAFile], {
      env: { ...cleanGitEnv(), SIGNIN_LANES: sixLanes.join(",") },
      encoding: "utf8",
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("EISDIR");
    expect(result.stderr).not.toContain("is missing");
  }, 60_000);

  it("says the snapshot file is missing when the path names no file, which is the line the directory case must not print", () => {
    const { dir, entry } = mountLikeConfigMap();
    const absent = join(dir, "no-snapshot-here.json");
    const result = spawnSync(process.execPath, [entry, absent], {
      env: { ...cleanGitEnv(), SIGNIN_LANES: sixLanes.join(",") },
      encoding: "utf8",
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("The snapshot file is missing at");
  }, 60_000);

  it("shows the stack of an error the check did not expect, not only its message", () => {
    const withNullRow = JSON.stringify({
      lanes: [null, ...JSON.parse(freshRows(sixLanes.slice(1))).lanes],
    });
    const result = runThroughSymlink(sixLanes.join(","), withNullRow);
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/TypeError/);
    expect(result.stderr).toMatch(/\n\s+at /);
  }, 60_000);
});
