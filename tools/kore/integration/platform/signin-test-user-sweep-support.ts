import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  cleanGitEnv,
  documentOf,
  type Doc,
} from "./signin-test-user-support.js";

export function sweepScriptOf(rendered: string): string {
  const script = (
    documentOf(rendered, "ConfigMap", "signin-sweep").data as Doc | undefined
  )?.["sweep.sh"];
  if (typeof script !== "string") {
    throw new Error(
      "the rendered ConfigMap signin-sweep has no sweep.sh: the flag must be on for this spec",
    );
  }
  return script;
}

export interface SweepStub {
  userDeleteRc?: number;
  secretDeleteRc?: number;
  noUsers?: boolean;
}

export interface SweepRun {
  calls: string[];
  status: number | null;
  output: string;
}

export function runSweep(script: string, stub: SweepStub = {}): SweepRun {
  const dir = mkdtempSync(join(tmpdir(), "signin-sweep-run-"));
  const bin = join(dir, "bin");
  mkdirSync(bin);
  const log = join(dir, "calls.log");
  const listing = stub.noUsers
    ? ":"
    : "printf '%s\\n' 'signin-check-proof|2000-01-01T00:00:00Z'";
  writeFileSync(
    join(bin, "kubectl"),
    [
      "#!/bin/sh",
      `echo "$*" >> "${log}"`,
      'case "$*" in',
      `  *"get users"*) ${listing} ;;`,
      `  *"delete users"*) exit ${stub.userDeleteRc ?? 0} ;;`,
      `  *"delete secret"*) exit ${stub.secretDeleteRc ?? 0} ;;`,
      "esac",
      "exit 0",
      "",
    ].join("\n"),
  );
  writeFileSync(join(dir, "sweep.sh"), script);
  chmodSync(join(bin, "kubectl"), 0o755);
  const result = spawnSync("sh", [join(dir, "sweep.sh")], {
    env: { ...cleanGitEnv(), PATH: `${bin}:${process.env.PATH}` },
    encoding: "utf8",
  });
  const calls = existsSync(log)
    ? readFileSync(log, "utf8").split("\n").filter(Boolean)
    : [];
  return {
    calls,
    status: result.status,
    output: `${result.stdout}${result.stderr}`,
  };
}
