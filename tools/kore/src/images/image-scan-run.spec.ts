import { expect, test } from "vitest";
import { main, runImageScan } from "./image-scan-run.js";
import {
  exited,
  fakeDeps,
  grypeClean,
  ignorePath,
  ok,
  runArgs,
} from "./image-scan.fixtures.js";

test("writes the database record of each target under its own .database.json name, and no other file", () => {
  const deps = fakeDeps({});
  runImageScan(runArgs, deps);
  expect(Object.keys(deps.written)).toEqual(["out/reference.database.json"]);
});

test("writes one record per target with the database it used, and no finding", () => {
  const deps = fakeDeps({});
  runImageScan(runArgs, deps);
  expect(JSON.parse(deps.written["out/reference.database.json"]!)).toEqual({
    target: "reference",
    database: {
      schemaVersion: "v6.1.3",
      built: "2027-01-09T12:00:00Z",
      from: "https://example.invalid/vulnerability-db.tar.zst",
    },
  });
});

test("updates the vulnerability database before the first scan", () => {
  const deps = fakeDeps({});
  runImageScan(runArgs, deps);
  expect(deps.calls[0]).toEqual({ command: "grype", args: ["db", "update"] });
  expect(
    deps.calls.findIndex((call) => call.command === "syft"),
  ).toBeGreaterThan(0);
});

test("still scans when the database update fails, and the database status decides the result", () => {
  const { publicLines } = runImageScan(
    runArgs,
    fakeDeps({ dbUpdate: exited(1) }),
  );
  expect(publicLines).toContain("reference: scan ran");
});

test("names the file to restore in the public line when the ignore file cannot be read, and names no report", () => {
  const { publicLines } = runImageScan(
    runArgs,
    fakeDeps({ files: { [ignorePath]: "not json" } }),
  );
  expect(publicLines).toContain(
    "Ignore file: not read. Restore infra/catalog/image-scan-ignore.json as JSON with an entries array, then scan again.",
  );
  expect(publicLines.join("\n")).not.toMatch(/report/i);
});

test("reads the ignore file from the repository root, not from the working directory", () => {
  const { publicLines } = runImageScan(runArgs, fakeDeps({}));
  expect(publicLines.join("\n")).not.toContain("Ignore file: not read");
});

test("prints the audit mode, the database record and the status of each scan, and nothing else", () => {
  const { publicLines } = runImageScan(runArgs, fakeDeps({}));
  expect(publicLines).toEqual([
    "Mode: audit. Nothing is refused.",
    "Database: schemaVersion v6.1.3, built 2027-01-09T12:00:00Z, from https://example.invalid/vulnerability-db.tar.zst.",
    "reference: scan ran",
  ]);
});

test("prints the cause from the fixed list when the database is out of date", () => {
  const { publicLines } = runImageScan(
    runArgs,
    fakeDeps({
      db: ok(
        JSON.stringify({
          schemaVersion: "v6.1.3",
          built: "2026-12-01T00:00:00Z",
          from: "https://example.invalid/vulnerability-db.tar.zst",
        }),
      ),
    }),
  );
  expect(publicLines).toContain("reference: scan failed: database out of date");
});

test("keeps a finding's name and number out of the public output, and writes them to the private report", () => {
  const deps = fakeDeps({});
  const { publicLines } = runImageScan(
    [...runArgs, "--report", "private/report.md"],
    deps,
  );
  const publicText = publicLines.join("\n");
  expect(publicText).not.toContain("CVE-2026-0001");
  expect(publicText).not.toContain("0001");
  expect(publicText).not.toContain("Critical");
  expect(publicText).not.toContain("express");
  expect(deps.written["private/report.md"]).toContain("CVE-2026-0001");
});

test("exits with the same code with and without a finding", () => {
  const withFinding: string[] = [];
  const withoutFinding: string[] = [];
  const exitWithFinding = main(runArgs, fakeDeps({}), (line) =>
    withFinding.push(line),
  );
  const exitWithoutFinding = main(
    runArgs,
    fakeDeps({ grype: ok(grypeClean) }),
    (line) => withoutFinding.push(line),
  );
  expect(exitWithFinding).toBe(0);
  expect(exitWithoutFinding).toBe(exitWithFinding);
  expect(withFinding.join("\n")).not.toContain("CVE-2026-0001");
});

test("exits with a code other than zero when a scan does not run", () => {
  expect(main(runArgs, fakeDeps({ syft: exited(1) }), () => {})).not.toBe(0);
});

test("exits with zero when every scan runs", () => {
  expect(main(runArgs, fakeDeps({}), () => {})).toBe(0);
});

test("prints one constant warning line when the database update fails", () => {
  const { publicLines } = runImageScan(
    runArgs,
    fakeDeps({ dbUpdate: exited(1) }),
  );
  expect(
    publicLines.filter(
      (line) =>
        line ===
        "Warning: the vulnerability database did not update. Run grype db update, then scan again.",
    ),
  ).toHaveLength(1);
});

test("prints no database update warning when the update succeeds", () => {
  const { publicLines } = runImageScan(runArgs, fakeDeps({}));
  expect(publicLines.join("\n")).not.toContain("did not update");
});

test("prints the fix for a cause in one constant warning line, and no fix in an image's line", () => {
  const { publicLines } = runImageScan(
    runArgs,
    fakeDeps({ syft: exited(127) }),
  );
  expect(publicLines).toContain("reference: scan failed: tool missing");
  expect(
    publicLines.filter((line) => line.startsWith("Warning: tool missing.")),
  ).toHaveLength(1);
});

test("refuses no release in audit mode, even with a blocking finding", () => {
  const { verdict } = runImageScan(runArgs, fakeDeps({}));
  expect(verdict.mode).toBe("audit");
  expect(verdict.refuses).toBe(false);
  expect(verdict.blocking).toHaveLength(1);
});
