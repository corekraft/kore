import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const template = new URL(
  "../../../infra/charts/signin-test-user/templates/sweeper.yaml",
  import.meta.url,
);

const cutoff = "2026-12-17T00:30:00Z";

function sweepScript(): string {
  const text = readFileSync(template, "utf8");
  const body = text.split("  sweep.sh: |\n")[1]?.split("\n---\n")[0] ?? "";
  return body
    .split("\n")
    .map((line) => line.replace(/^ {4}/, ""))
    .join("\n")
    .replace("{{ .Values.namespace }}", "kore-signin-test")
    .replace("{{ .Values.ttlSeconds }}", "1800");
}

interface SweepRun {
  calls: string[];
  status: number | null;
}

function runSweep(
  users: string,
  failFirstDelete = false,
  breakAt: "none" | "get" | "date" = "none",
): SweepRun {
  const dir = mkdtempSync(join(tmpdir(), "sweeper-run-"));
  const log = join(dir, "calls.log");
  const marker = join(dir, "failed-once");
  writeFileSync(join(dir, "sweep.sh"), sweepScript());
  writeFileSync(
    join(dir, "kubectl"),
    [
      "#!/bin/sh",
      `echo "$*" >> ${log}`,
      'case "$*" in',
      breakAt === "get"
        ? "  *'get users'*) exit 1 ;;"
        : "  *'get users'*) printf '%b' " + JSON.stringify(users) + " ;;",
      `  *'delete users'*) if [ "${failFirstDelete ? "1" : "0"}" = "1" ] && [ ! -f ${marker} ]; then touch ${marker}; exit 1; fi ;;`,
      "esac",
    ].join("\n") + "\n",
  );
  writeFileSync(
    join(dir, "date"),
    breakAt === "date"
      ? "#!/bin/sh\nexit 1\n"
      : [
          "#!/bin/sh",
          'case "$*" in',
          `  *-d*) printf '%s\\n' ${cutoff} ;;`,
          "  *+%s*) printf '%s\\n' 1797550200 ;;",
          "  *) printf '%s\\n' 2026-12-17T01:00:00Z ;;",
          "esac",
        ].join("\n") + "\n",
  );
  chmodSync(join(dir, "kubectl"), 0o755);
  chmodSync(join(dir, "date"), 0o755);
  const result = spawnSync("/bin/sh", [join(dir, "sweep.sh")], {
    env: { PATH: `${dir}:${process.env.PATH ?? ""}` },
    encoding: "utf8",
  });
  let calls: string[] = [];
  try {
    calls = readFileSync(log, "utf8").trim().split("\n");
  } catch {
    calls = [];
  }
  return { calls, status: result.status };
}

describe("the sweeper removes a User by its creation time, and nothing else", () => {
  it("removes an old User and ignores a far-future end-time value in its line", () => {
    const run = runSweep("old-user|2026-12-17T00:00:00Z|2100-01-01T00:00:00Z");
    expect(run.calls.join("\n")).toMatch(
      /delete users\.user\.keycloak\.m\.crossplane\.io old-user --wait=false/,
    );
  });

  it("keeps a young User, created inside the TTL", () => {
    const run = runSweep("young-user|2026-12-17T00:45:00Z");
    expect(run.calls.join("\n")).not.toMatch(/delete users/);
  });

  it("keeps the proof User while it is young, and leaves its Secret alone", () => {
    const run = runSweep("signin-check-proof|2026-12-17T00:50:00Z");
    expect(run.calls.join("\n")).not.toMatch(/delete users/);
    expect(run.calls.join("\n")).not.toMatch(/delete secret/);
  });

  it("removes the password Secret with each User it removes", () => {
    const run = runSweep("old-user|2026-12-17T00:00:00Z");
    expect(run.calls.join("\n")).toMatch(
      /delete secret signin-test-password --wait=false --ignore-not-found/,
    );
  });

  it("removes an orphaned password Secret when no User remains", () => {
    const run = runSweep("young-user|2026-12-17T00:45:00Z");
    expect(run.calls.join("\n")).toMatch(
      /delete secret signin-test-password --wait=false --ignore-not-found/,
    );
  });
});

describe("the sweeper keeps going after a failed delete, and reports the failure", () => {
  it("still removes the second User and the Secret when the first delete fails, and exits non-zero", () => {
    const run = runSweep(
      "first-old|2026-12-17T00:00:00Z\nsecond-old|2026-12-17T00:00:00Z",
      true,
    );
    const text = run.calls.join("\n");
    expect(text).toMatch(
      /delete users\.user\.keycloak\.m\.crossplane\.io second-old/,
    );
    expect(
      text.match(/delete secret signin-test-password/g)?.length ?? 0,
    ).toBeGreaterThanOrEqual(2);
    expect(run.status).not.toBe(0);
  });

  it("exits zero when every delete succeeds", () => {
    const run = runSweep("old-user|2026-12-17T00:00:00Z");
    expect(run.status).toBe(0);
  });
});

describe("the sweeper waits on no delete, so it needs no get and no watch", () => {
  it("never waits and never sets a timeout", () => {
    const run = runSweep("old-user|2026-12-17T00:00:00Z");
    const text = run.calls.join("\n");
    expect(text).not.toMatch(/--wait=true/);
    expect(text).not.toMatch(/--timeout/);
  });
});

describe("the sweeper deletes nothing when it cannot list Users or compute the cutoff", () => {
  it("exits non-zero and makes no delete call when kubectl cannot list the Users", () => {
    const run = runSweep("old-user|2026-12-17T00:00:00Z", false, "get");
    expect(run.status).not.toBe(0);
    expect(run.calls.join("\n")).not.toMatch(/delete/);
  });

  it("exits non-zero and makes no delete call when date cannot compute the cutoff", () => {
    const run = runSweep("old-user|2026-12-17T00:00:00Z", false, "date");
    expect(run.status).not.toBe(0);
    expect(run.calls.join("\n")).not.toMatch(/delete/);
  });
});
