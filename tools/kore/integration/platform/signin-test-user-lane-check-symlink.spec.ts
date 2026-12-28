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

function mountLikeConfigMap(snapshotLanes: string[]): {
  entry: string;
  snapshot: string;
} {
  const dir = mkdtempSync(join(tmpdir(), "signin-lane-symlink-"));
  const data = join(dir, "..data");
  mkdirSync(data);
  for (const name of ["lane-check.mjs", "lane-rows.mjs"]) {
    copyFileSync(new URL(name, files), join(data, name));
    symlinkSync(`..data/${name}`, join(dir, name));
  }
  const snapshot = join(dir, "snapshot.json");
  writeFileSync(
    snapshot,
    JSON.stringify({
      lanes: snapshotLanes.map((name) => ({
        name,
        asOf: new Date().toISOString(),
        blockers: [],
      })),
    }),
  );
  return { entry: join(dir, "lane-check.mjs"), snapshot };
}

function runThroughSymlink(lanes: string, snapshotLanes: string[] = sixLanes) {
  const { entry, snapshot } = mountLikeConfigMap(snapshotLanes);
  return spawnSync(process.execPath, [entry, snapshot], {
    env: { ...cleanGitEnv(), SIGNIN_LANES: lanes },
    encoding: "utf8",
  });
}

describe("the lane check run through the ConfigMap mount's symlink", () => {
  it("runs its check and exits non-zero when a named lane is missing from the snapshot", () => {
    const result = runThroughSymlink(
      sixLanes.join(","),
      sixLanes.filter((name) => name !== "identity"),
    );
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("identity state=missing age=unknown FAIL");
  }, 60_000);

  it("runs its check and exits zero only when it prints a PASS line for each of the six lanes", () => {
    const result = runThroughSymlink(sixLanes.join(","));
    expect(result.status).toBe(0);
    const passes = result.stdout
      .split("\n")
      .filter((line) => line.endsWith(" PASS"));
    expect(passes).toHaveLength(6);
  }, 60_000);

  it("exits non-zero with fewer than six names, even when every named lane passes", () => {
    const result = runThroughSymlink(sixLanes.slice(0, 5).join(","));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("six lanes");
  }, 60_000);
});
