import { expect, test } from "vitest";
import { main, runImageScan } from "./image-scan-run.js";
import { fakeDeps, grypeClean, ok, runArgs } from "./image-scan.fixtures.js";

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

test("refuses no release in audit mode, even with a blocking finding", () => {
  const { verdict } = runImageScan(runArgs, fakeDeps({}));
  expect(verdict.mode).toBe("audit");
  expect(verdict.refuses).toBe(false);
  expect(verdict.blocking).toHaveLength(1);
});
