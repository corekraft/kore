import { expect, test, vi } from "vitest";
import {
  readDatabase,
  realDeps,
  scanTarget,
  updateDatabase,
} from "./image-scan-runner.js";
import { outputLimitBytes } from "./image-scan-spawn.js";
import {
  dbJson,
  exited,
  fakeDeps,
  ok,
  reference,
  sbom,
  timedOut,
} from "./image-scan.fixtures.js";

const spawnSync = vi.hoisted(() => vi.fn());
vi.mock("node:child_process", () => ({ spawnSync }));

test("ends a hung tool with SIGKILL when its time limit passes", () => {
  spawnSync.mockReturnValue({
    status: 0,
    stdout: "",
    stderr: "",
    error: undefined,
  });
  realDeps.run("syft", ["docker:reference"], {
    timeoutMs: 300_000,
    env: { PATH: "/tools" },
  });
  expect(spawnSync).toHaveBeenCalledWith("syft", ["docker:reference"], {
    encoding: "utf8",
    maxBuffer: outputLimitBytes,
    timeout: 300_000,
    env: { PATH: "/tools" },
    killSignal: "SIGKILL",
  });
});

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

test.each([
  "docker:ghcr.io/corekraft/kore/reference:v1",
  `registry:ghcr.io/corekraft/kore/templates/kotlin-bff@sha256:${"a".repeat(64)}`,
])("passes the Syft source %s to Syft unchanged", (source) => {
  const deps = fakeDeps({ files: { "out/reference.spdx.json": sbom } });
  scanTarget(deps, { name: "reference", reference: source, outDir: "out" });
  expect(deps.calls[0]?.args[0]).toBe(source);
});

test.each([
  "docker-archive:templates/kotlin-bff/build/jib-image.tar",
  "oci-archive:templates/kotlin-bff/build/jib-image.tar",
])(
  "treats the removed archive source %s as an image name to pull through docker",
  (source) => {
    const deps = fakeDeps({ files: { "out/reference.spdx.json": sbom } });
    scanTarget(deps, { name: "reference", reference: source, outDir: "out" });
    expect(deps.calls[0]?.args[0]).toBe(`docker:${source}`);
  },
);

test("gives each finding the digest of the scanned image reference", () => {
  const digest = `sha256:${"a".repeat(64)}`;
  const scan = scanTarget(fakeDeps({}), {
    name: "reference",
    reference: `ghcr.io/corekraft/kore/reference@${digest}`,
    outDir: "out",
  });
  expect(scan.findings[0]?.digest).toBe(digest);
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

test("keeps the last three lines of the error output of Syft in the problem of a failed scan", () => {
  const scan = scanTarget(
    fakeDeps({
      syft: {
        code: 1,
        stdout: "",
        stderr:
          "line one\nline two\nline three\nline four\nfatal: image unknown\n",
        durationMs: 0,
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
    fakeDeps({
      grype: {
        code: 2,
        stdout: "",
        stderr: "database is locked",
        durationMs: 0,
      },
    }),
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

test("updates the Grype database with only the variables it needs, and reports whether it succeeded", () => {
  const deps = fakeDeps({ environment: hostEnvironment });
  expect(updateDatabase(deps, "out")).toBe(true);
  expect(deps.calls.map((call) => [call.command, call.args])).toEqual([
    ["grype", ["db", "update"]],
  ]);
  expect(deps.calls.map((call) => call.options.env)).toEqual([toolEnvironment]);
});

test("reports a failed database update without throwing", () => {
  expect(updateDatabase(fakeDeps({ db: exited(1) }), "out")).toBe(false);
});
