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

function sweepScript(): string {
  const text = readFileSync(template, "utf8");
  const body = text.split("  sweep.sh: |\n")[1]?.split("\n---\n")[0] ?? "";
  return body
    .split("\n")
    .map((line) => line.replace(/^ {4}/, ""))
    .join("\n")
    .replace("{{ .Values.namespace }}", "kore-signin-test");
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
  writeFileSync(join(dir, "date"), `#!/bin/sh\nprintf '%s\\n' ${clock}\n`);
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

const users = [
  "expired-user 2026-12-17T00:30:00Z",
  "now-user 2026-12-17T01:00:00Z",
  "ahead-user 2026-12-17T02:00:00Z",
  "person-user ",
].join("\n");

describe("the sweeper, run against stub kubectl and date", () => {
  it("deletes the expired User and its password Secret, and only those", () => {
    const calls = runSweep(users);
    expect(calls.join("\n")).toMatch(
      /delete users\.user\.keycloak\.m\.crossplane\.io expired-user/,
    );
    expect(calls.join("\n")).toMatch(/delete secret signin-test-password/);
  });

  it("keeps a User whose end time is ahead of the clock", () => {
    expect(runSweep(users).join("\n")).not.toMatch(/ahead-user/);
  });

  it("keeps a User whose end time equals the clock, since it has not passed", () => {
    expect(runSweep(users).join("\n")).not.toMatch(/now-user/);
  });

  it("keeps a User with no end time, so an account without the mark is never removed", () => {
    expect(runSweep(users).join("\n")).not.toMatch(/person-user/);
  });
});
