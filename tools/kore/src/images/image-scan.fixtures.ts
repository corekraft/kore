import type {
  CommandOptions,
  CommandResult,
  ScanDeps,
} from "./image-scan-runner.js";

export const reference = "ghcr.io/corekraft/kore/reference:v1.2.3";
export const ok = (stdout = ""): CommandResult => ({
  code: 0,
  stdout,
  stderr: "",
  durationMs: 0,
});
export const exited = (code: number): CommandResult => ({
  code,
  stdout: "",
  stderr: "",
  durationMs: 0,
});
export const timedOut = (): CommandResult => ({
  code: 1,
  stdout: "",
  timedOut: true,
  stderr: "",
  durationMs: 0,
});
export const took = (durationMs: number, result: CommandResult) => ({
  ...result,
  durationMs,
});
export const sbom = JSON.stringify({ packages: [{ name: "express" }] });
export const grypeWithFinding = JSON.stringify({
  matches: [
    {
      vulnerability: {
        id: "CVE-2026-0001",
        severity: "Critical",
        fix: { state: "fixed", versions: [] },
      },
    },
  ],
});
export const grypeClean = JSON.stringify({ matches: [] });
export const dbJson = JSON.stringify({
  schemaVersion: "v6.1.3",
  built: "2027-01-09T12:00:00Z",
  from: "https://example.invalid/vulnerability-db.tar.zst",
});
export const runArgs = ["--target", `reference=${reference}`, "--out", "out"];

const defaultEnvironment = {
  PATH: "/usr/bin",
  HOME: "/home/scanner",
  TMPDIR: "/tmp/scanner",
};

export function fakeDeps(replies: {
  syft?: CommandResult;
  grype?: CommandResult;
  db?: CommandResult;
  files?: Record<string, string>;
  written?: Record<string, string>;
  environment?: Record<string, string | undefined>;
  sbomWritten?: boolean;
  processId?: number;
  now?: string;
  freeBytes?: number;
}): ScanDeps & {
  calls: { command: string; args: string[]; options: CommandOptions }[];
  written: Record<string, string>;
  made: string[];
} {
  const made: string[] = [];
  const calls: { command: string; args: string[]; options: CommandOptions }[] =
    [];
  const written: Record<string, string> = { ...replies.written };
  const files: Record<string, string> = {
    "infra/catalog/image-scan-ignore.json": '{"entries": []}',
    ...replies.files,
  };
  return {
    calls,
    written,
    made,
    environment: () => replies.environment ?? defaultEnvironment,
    processId: () => replies.processId ?? 1000,
    now: () => replies.now ?? "2027-01-10T06:00:00Z",
    remove: (path) => {
      delete written[path];
    },
    freeBytes: () => replies.freeBytes ?? 50 * 1024 ** 3,
    run(command, args, options) {
      calls.push({ command, args, options });
      if (command === "syft") {
        const result = replies.syft ?? ok();
        const spdx = args.find((arg) => arg.startsWith("spdx-json="));
        if (result.code === 0 && replies.sbomWritten !== false && spdx) {
          written[spdx.slice("spdx-json=".length)] = sbom;
        }
        return result;
      }
      if (args[0] === "db") {
        return replies.db ?? ok(dbJson);
      }
      return replies.grype ?? ok(grypeWithFinding);
    },
    readText: (path) => written[path] ?? files[path],
    write(path, text) {
      written[path] = text;
    },
    mkdir(path) {
      made.push(path);
    },
  };
}
