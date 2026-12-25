import type { CommandResult, ScanDeps } from "./image-scan-runner.js";

export const reference = "ghcr.io/corekraft/kore/reference:v1.2.3";
export const ok = (stdout = ""): CommandResult => ({ code: 0, stdout });
export const exited = (code: number): CommandResult => ({ code, stdout: "" });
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
export const repositoryRoot = "/repo";
export const ignorePath = `${repositoryRoot}/infra/catalog/image-scan-ignore.json`;

export function fakeDeps(replies: {
  syft?: CommandResult;
  grype?: CommandResult;
  db?: CommandResult;
  dbUpdate?: CommandResult;
  files?: Record<string, string>;
}): ScanDeps & {
  calls: { command: string; args: string[] }[];
  written: Record<string, string>;
} {
  const calls: { command: string; args: string[] }[] = [];
  const written: Record<string, string> = {};
  const files: Record<string, string> = {
    [ignorePath]: '{"entries": []}',
    "out/reference.spdx.json": sbom,
    ...replies.files,
  };
  return {
    calls,
    written,
    repositoryRoot,
    run(command, args) {
      calls.push({ command, args });
      if (command === "syft") {
        return replies.syft ?? ok();
      }
      if (args[0] === "db" && args[1] === "update") {
        return replies.dbUpdate ?? ok();
      }
      if (args[0] === "db") {
        return replies.db ?? ok(dbJson);
      }
      return replies.grype ?? ok(grypeWithFinding);
    },
    readText: (path) => files[path],
    write(path, text) {
      written[path] = text;
    },
    mkdir() {},
    now: () => "2027-01-10T06:00:00Z",
  };
}
