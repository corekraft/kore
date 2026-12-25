import { expect, test } from "vitest";
import { readDatabase, scanTarget } from "./image-scan-runner.js";
import {
  dbJson,
  exited,
  fakeDeps,
  grypeWithFinding,
  ok,
  reference,
  sbom,
  timedOut,
  took,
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
  expect(readDatabase(fakeDeps({ db: ok(dbJson) }), "out")).toEqual({
    status: {
      schemaVersion: "v6.1.3",
      built: "2027-01-09T12:00:00Z",
      from: "https://example.invalid/vulnerability-db.tar.zst",
    },
  });
});

test("names the cause database missing when grype db status cannot be read", () => {
  const database = readDatabase(fakeDeps({ db: exited(1) }), "out");
  expect(database.cause).toBe("database missing");
  expect(database.problem).toBe("grype db status exited with code 1.");
});

test("names the cause tool missing when Grype is not installed for the database check", () => {
  const database = readDatabase(fakeDeps({ db: exited(127) }), "out");
  expect(database.cause).toBe("tool missing");
  expect(database.problem).toBe("Grype is not on PATH.");
});

test("names the cause database missing when grype db status prints no database fields", () => {
  const database = readDatabase(fakeDeps({ db: ok("{}") }), "out");
  expect(database.cause).toBe("database missing");
  expect(database.problem).toBe(
    "grype db status printed no schemaVersion, built and from.",
  );
});

test("limits each command of a scan to five minutes", () => {
  const deps = fakeDeps({});
  scanTarget(deps, { name: "reference", reference, outDir: "out" });
  expect(deps.calls.map((call) => call.options.timeoutMs)).toEqual([
    5 * 60 * 1000,
    5 * 60 * 1000,
  ]);
});

test("names the cause scan incomplete when Syft reaches its time limit", () => {
  const scan = scanTarget(fakeDeps({ syft: timedOut() }), {
    name: "reference",
    reference,
    outDir: "out",
  });
  expect(scan.status).toBe("incomplete");
  expect(scan.cause).toBe("scan incomplete");
});

test("names the cause scan incomplete when Grype reaches its time limit", () => {
  const scan = scanTarget(fakeDeps({ grype: timedOut() }), {
    name: "reference",
    reference,
    outDir: "out",
  });
  expect(scan.cause).toBe("scan incomplete");
});

test("names the cause scan incomplete when grype db status reaches its time limit", () => {
  const database = readDatabase(fakeDeps({ db: timedOut() }), "out");
  expect(database.cause).toBe("scan incomplete");
});

test("keeps the time that the commands of the job used in the output folder", () => {
  const deps = fakeDeps({
    syft: took(60_000, ok()),
    grype: took(30_000, ok(grypeWithFinding)),
  });
  scanTarget(deps, { name: "reference", reference, outDir: "out" });
  expect(deps.written["out/scan-budget.json"]).toBe(
    JSON.stringify({ usedMs: 90_000 }),
  );
});

test("gives a command the smaller of five minutes and the time that remains in the budget", () => {
  const first = fakeDeps({ syft: took(8 * 60_000, ok()) });
  scanTarget(first, { name: "reference", reference, outDir: "out" });
  const later = fakeDeps({ written: first.written });
  scanTarget(later, { name: "reference", reference, outDir: "out" });
  expect(later.calls.map((call) => call.options.timeoutMs)).toEqual([
    2 * 60_000,
    2 * 60_000,
  ]);
});

test("a long pause between two scans uses no budget", () => {
  const first = fakeDeps({ syft: took(60_000, ok()) });
  scanTarget(first, { name: "reference", reference, outDir: "out" });
  const later = fakeDeps({ written: first.written });
  scanTarget(later, { name: "reference", reference, outDir: "out" });
  expect(later.calls.map((call) => call.options.timeoutMs)).toEqual([
    5 * 60 * 1000,
    5 * 60 * 1000,
  ]);
  expect(later.written["out/scan-budget.json"]).toBe(
    JSON.stringify({ usedMs: 60_000 }),
  );
});

test("does not start a command of a later scan once the budget is used up", () => {
  const first = fakeDeps({ syft: took(10 * 60_000, ok()) });
  scanTarget(first, { name: "reference", reference, outDir: "out" });
  const later = fakeDeps({ written: first.written });
  const scan = scanTarget(later, {
    name: "reference",
    reference,
    outDir: "out",
  });
  expect(later.calls).toEqual([]);
  expect(scan.status).toBe("incomplete");
  expect(scan.cause).toBe("scan incomplete");
  expect(scan.problem).toBe(
    "The scan budget of the job is used up before Syft starts. The time used is kept in out/scan-budget.json.",
  );
});

test("names the budget file when the file that keeps the time used cannot be read", () => {
  const scan = scanTarget(
    fakeDeps({
      written: { "out/scan-budget.json": "not json" },
    }),
    { name: "reference", reference, outDir: "out" },
  );
  expect(scan.cause).toBe("scan incomplete");
  expect(scan.problem).toBe(
    "The scan budget file out/scan-budget.json cannot be read.",
  );
});

test("does not start grype db status once the budget is used up", () => {
  const first = fakeDeps({ syft: took(10 * 60_000, ok()) });
  scanTarget(first, { name: "reference", reference, outDir: "out" });
  const later = fakeDeps({ written: first.written });
  const database = readDatabase(later, "out");
  expect(later.calls).toEqual([]);
  expect(database.cause).toBe("scan incomplete");
  expect(database.problem).toBe(
    "The scan budget of the job is used up before grype db status starts. The time used is kept in out/scan-budget.json.",
  );
});

test("the database check spends its time from the shared budget", () => {
  const deps = fakeDeps({ db: took(30_000, ok(dbJson)) });
  readDatabase(deps, "out");
  expect(deps.written["out/scan-budget.json"]).toBe(
    JSON.stringify({ usedMs: 30_000 }),
  );
});

const fakeSecret = () => ["fake", "secret", "value"].join("-");
const hostEnvironment = {
  PATH: "/usr/bin",
  HOME: "/home/scanner",
  TMPDIR: "/tmp/scanner",
  DOCKER_HOST: "unix:///var/run/docker.sock",
  GRYPE_DB_CACHE_DIR: "/home/scanner/.cache/grype",
  REGISTRY_PASSWORD: fakeSecret(),
  GITHUB_TOKEN: fakeSecret(),
};
const toolEnvironment = {
  DOCKER_CONFIG: "out/docker-config",
  PATH: "/usr/bin",
  HOME: "/home/scanner",
  TMPDIR: "/tmp/scanner",
  DOCKER_HOST: "unix:///var/run/docker.sock",
  GRYPE_DB_CACHE_DIR: "/home/scanner/.cache/grype",
};

test("gives Syft and Grype only the variables they need, and an empty docker config folder", () => {
  const deps = fakeDeps({ environment: hostEnvironment });
  scanTarget(deps, { name: "reference", reference, outDir: "out" });
  expect(deps.calls.map((call) => call.options.env)).toEqual([
    toolEnvironment,
    toolEnvironment,
  ]);
  expect(deps.made).toEqual(["out/docker-config"]);
});

test("gives grype db status only the variables it needs", () => {
  const deps = fakeDeps({ environment: hostEnvironment });
  readDatabase(deps, "out");
  expect(deps.calls.map((call) => call.options.env)).toEqual([toolEnvironment]);
});
