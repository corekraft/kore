import { existsSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import {
  cannotStartCode,
  commandResultOf,
  readDatabase,
  realDeps,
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

test("names the cause scan incomplete when Syft cannot start", () => {
  const scan = scanTarget(fakeDeps({ syft: exited(126) }), {
    name: "reference",
    reference,
    outDir: "out",
  });
  expect(scan.cause).toBe("scan incomplete");
});

test("maps a start error other than a missing tool to the code of a scanner that cannot start", () => {
  const error = Object.assign(new Error("spawnSync syft EACCES"), {
    code: "EACCES",
  });
  expect(commandResultOf({ error, status: null, stdout: "" }).code).toBe(
    cannotStartCode,
  );
});

test("maps a start error for a missing tool to the code of a missing tool", () => {
  const error = new Error("spawnSync syft ENOENT");
  expect(commandResultOf({ error, status: null, stdout: "" }).code).toBe(127);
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

test("finds the repository root from the module's own location, whatever the working directory", () => {
  expect(
    existsSync(
      join(realDeps.repositoryRoot, "infra/catalog/image-scan-ignore.json"),
    ),
  ).toBe(true);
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
  expect(database.problem).toBe(
    "grype db status exited with code 1. Run grype db update, then scan again.",
  );
});
