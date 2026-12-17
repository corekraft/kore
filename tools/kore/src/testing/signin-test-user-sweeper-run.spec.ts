import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const template = new URL(
  "../../../../infra/charts/signin-test-user/templates/sweeper.yaml",
  import.meta.url,
);

const clock = "2026-12-17T01:00:00Z";
const cutoff = "2026-12-16T23:30:00Z";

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

function runSweep(users: string): string[] {
  const dir = mkdtempSync(join(tmpdir(), "sweeper-run-"));
  const log = join(dir, "calls.log");
  writeFileSync(join(dir, "sweep.sh"), sweepScript());
  writeFileSync(
    join(dir, "kubectl"),
    [
      "#!/bin/sh",
      `echo "$*" >> ${log}`,
      'case "$*" in',
      "  *'get users'*) printf '%b' " + JSON.stringify(users) + " ;;",
      "esac",
    ].join("\n") + "\n",
  );
  writeFileSync(
    join(dir, "date"),
    [
      "#!/bin/sh",
      'case "$*" in',
      `  *-d*) printf '%s\\n' ${cutoff} ;;`,
      "  *+%s*) printf '%s\\n' 1797550200 ;;",
      `  *) printf '%s\\n' ${clock} ;;`,
      "esac",
    ].join("\n") + "\n",
  );
  chmodSync(join(dir, "kubectl"), 0o755);
  chmodSync(join(dir, "date"), 0o755);
  const result = spawnSync("/bin/sh", [join(dir, "sweep.sh")], {
    env: { PATH: `${dir}:${process.env.PATH ?? ""}` },
    encoding: "utf8",
  });
  if (result.status !== 0) {
    throw new Error(`the sweeper exited ${result.status}: ${result.stderr}`);
  }
  try {
    return readFileSync(log, "utf8").trim().split("\n");
  } catch {
    return [];
  }
}

const withProofUser = [
  "expired-user|2026-12-17T00:30:00Z|2026-12-16T20:00:00Z",
  "now-user|2026-12-17T01:00:00Z|2026-12-16T20:00:00Z",
  "ahead-user|2026-12-17T02:00:00Z|2026-12-16T20:00:00Z",
  "old-no-mark||2026-12-16T22:00:00Z",
  "new-no-mark||2026-12-17T00:45:00Z",
  "signin-check-proof|2026-12-17T00:30:00Z|2026-12-16T20:00:00Z",
].join("\n");

const withoutProofUser = [
  "expired-user|2026-12-17T00:30:00Z|2026-12-16T20:00:00Z",
].join("\n");

describe("the sweeper, run against stub kubectl and date: which Users it removes", () => {
  it("removes a User whose end time has passed", () => {
    expect(runSweep(withProofUser).join("\n")).toMatch(
      /delete users\.user\.keycloak\.m\.crossplane\.io expired-user --wait=false/,
    );
  });

  it("keeps a User whose end time equals the clock, since it has not passed", () => {
    expect(runSweep(withProofUser).join("\n")).not.toMatch(
      /delete users\.user\.keycloak\.m\.crossplane\.io now-user/,
    );
  });

  it("keeps a User whose end time is ahead of the clock", () => {
    expect(runSweep(withProofUser).join("\n")).not.toMatch(
      /delete users\.user\.keycloak\.m\.crossplane\.io ahead-user/,
    );
  });

  it("removes a User with no end time once its creation is older than the TTL", () => {
    expect(runSweep(withProofUser).join("\n")).toMatch(
      /delete users\.user\.keycloak\.m\.crossplane\.io old-no-mark/,
    );
  });

  it("keeps a User with no end time whose creation is still inside the TTL", () => {
    expect(runSweep(withProofUser).join("\n")).not.toMatch(
      /delete users\.user\.keycloak\.m\.crossplane\.io new-no-mark/,
    );
  });
});

describe("the sweeper, run against stub kubectl and date: which Secrets it removes", () => {
  it("removes the password Secret with the User it removes", () => {
    expect(runSweep(withoutProofUser).join("\n")).toMatch(
      /delete secret signin-test-password --wait=false --ignore-not-found/,
    );
  });

  it("removes an orphaned password Secret when no User remains", () => {
    const calls = runSweep(withoutProofUser).join("\n");
    expect(calls).toMatch(/delete secret signin-test-password --wait=false/);
  });

  it("leaves the password Secret alone while its User remains and is not expired", () => {
    const calls = runSweep(withProofUser).join("\n");
    expect(calls).not.toMatch(/no User remains/);
    expect(calls).not.toMatch(
      /keeping signin-check-proof: its end time has not passed[\s\S]*delete secret/,
    );
  });

  it("waits on no delete, so it needs no get and no watch", () => {
    const calls = runSweep(withProofUser).join("\n");
    expect(calls).not.toMatch(/--wait=true/);
    expect(calls).not.toMatch(/--timeout/);
  });
});
