import { expect, test } from "vitest";
import {
  readDatabase,
  outputLimitBytes,
  resultOfSpawn,
  scanTarget,
} from "./image-scan-runner.js";
import {
  dbJson,
  exited,
  fakeDeps,
  ok,
  reference,
  sbom,
} from "./image-scan.fixtures.js";

test("runs Syft on the built image and Grype on its SBOM, then reads the findings", () => {
  const deps = fakeDeps({});
  const scan = scanTarget(deps, {
    name: "reference",
    reference,
    outDir: "out",
  });
  expect(deps.calls.map((call) => [call.command, call.args])).toEqual([
    [
      "syft",
      [
        `docker:${reference}`,
        "-o",
        "spdx-json=out/reference.spdx.json",
        "-o",
        "cyclonedx-json=out/reference.cdx.json",
      ],
    ],
    ["grype", ["sbom:out/reference.spdx.json", "-o", "json"]],
  ]);
  expect(scan).toEqual({
    target: "reference",
    status: "scanned",
    findings: [
      {
        target: "reference",
        id: "CVE-2026-0001",
        severity: "Critical",
        fixed: true,
      },
    ],
  });
});

test("names the cause image not readable when Syft exits non-zero", () => {
  const scan = scanTarget(fakeDeps({ syft: exited(1) }), {
    name: "reference",
    reference,
    outDir: "out",
  });
  expect(scan.status).toBe("failed");
  expect(scan.cause).toBe("image not readable");
});

test("names the cause tool missing when Syft is not installed", () => {
  const scan = scanTarget(fakeDeps({ syft: exited(127) }), {
    name: "reference",
    reference,
    outDir: "out",
  });
  expect(scan.cause).toBe("tool missing");
});

test("names the cause scan incomplete when the SBOM lists no package", () => {
  const scan = scanTarget(
    fakeDeps({
      files: { "out/reference.spdx.json": JSON.stringify({ packages: [] }) },
    }),
    { name: "reference", reference, outDir: "out" },
  );
  expect(scan.status).toBe("incomplete");
  expect(scan.cause).toBe("scan incomplete");
});

test("keeps the SBOM text of the scan in the SBOM file, not in the result", () => {
  const scan = scanTarget(
    fakeDeps({ files: { "out/reference.spdx.json": sbom } }),
    {
      name: "reference",
      reference,
      outDir: "out",
    },
  );
  expect(JSON.stringify(scan)).not.toContain("express");
});

test("reads the schemaVersion, built and from of grype db status", () => {
  expect(readDatabase(fakeDeps({ db: ok(dbJson) }))).toEqual({
    status: {
      schemaVersion: "v6.1.3",
      built: "2027-01-09T12:00:00Z",
      from: "https://example.invalid/vulnerability-db.tar.zst",
    },
  });
});

test("names the cause database missing when grype db status cannot be read", () => {
  const database = readDatabase(fakeDeps({ db: exited(1) }));
  expect(database.cause).toBe("database missing");
  expect(database.problem).toBe("grype db status exited with code 1.");
});

test("names the cause tool missing when Grype is not installed for the database check", () => {
  const database = readDatabase(fakeDeps({ db: exited(127) }));
  expect(database.cause).toBe("tool missing");
  expect(database.problem).toBe("Grype is not on PATH.");
});

test("names the cause database missing when grype db status prints no database fields", () => {
  const database = readDatabase(fakeDeps({ db: ok("{}") }));
  expect(database.cause).toBe("database missing");
  expect(database.problem).toBe(
    "grype db status printed no schemaVersion, built and from.",
  );
});

test("keeps the last three lines of the error output of Syft in the problem of a failed scan", () => {
  const scan = scanTarget(
    fakeDeps({
      syft: {
        code: 1,
        stdout: "",
        stderr:
          "line one\nline two\nline three\nline four\nfatal: image unknown\n",
      },
    }),
    { name: "reference", reference, outDir: "out" },
  );
  expect(scan.problem).toBe(
    "Syft exited with code 1. Last output: line three | line four | fatal: image unknown",
  );
});

test("keeps the last lines of the error output of Grype in the problem of a failed scan", () => {
  const scan = scanTarget(
    fakeDeps({ grype: { code: 2, stdout: "", stderr: "database is locked" } }),
    { name: "reference", reference, outDir: "out" },
  );
  expect(scan.problem).toBe(
    "Grype exited with code 2. Last output: database is locked",
  );
});

test("names a failed scan without a last output when the tool wrote nothing to its error output", () => {
  const scan = scanTarget(fakeDeps({ syft: exited(1) }), {
    name: "reference",
    reference,
    outDir: "out",
  });
  expect(scan.problem).toBe("Syft exited with code 1.");
});

const spawnError = (code: string) =>
  Object.assign(new Error(`spawnSync syft ${code}`), { code });

test("reports a missing tool, a spawn error with code ENOENT, as exit code 127", () => {
  const result = resultOfSpawn("syft", {
    status: null,
    stdout: null,
    stderr: null,
    error: spawnError("ENOENT"),
  });
  expect(result.code).toBe(127);
});

test("names the output limit and its fix when a command writes more output than the limit", () => {
  expect(() =>
    resultOfSpawn("grype", {
      status: null,
      stdout: null,
      stderr: null,
      error: spawnError("ENOBUFS"),
    }),
  ).toThrow(
    `grype wrote more output than the ${outputLimitBytes} byte limit. Raise outputLimitBytes in image-scan-runner.ts, then scan again.`,
  );
});

test("throws a spawn error that is not a missing tool, with the command and the error", () => {
  expect(() =>
    resultOfSpawn("syft", {
      status: null,
      stdout: null,
      stderr: null,
      error: spawnError("EACCES"),
    }),
  ).toThrow(
    "syft could not start: spawnSync syft EACCES. Check that syft is installed and can run, then scan again.",
  );
});
