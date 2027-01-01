import { expect, test } from "vitest";
import { main, runImageScan } from "./image-scan-run.js";
import {
  exited,
  fakeDeps,
  grypeClean,
  grypeWithFinding,
  ok,
  runArgs,
  sbom,
  timedOut,
  took,
} from "./image-scan.fixtures.js";

const now = "2027-01-10T06:00:00Z";
const oldDb = JSON.stringify({
  schemaVersion: "v6.1.3",
  built: "2026-12-01T00:00:00Z",
  from: "https://example.invalid/vulnerability-db.tar.zst",
});

function runDeps(replies: Parameters<typeof fakeDeps>[0] = {}) {
  return Object.assign(fakeDeps(replies), { now: () => now });
}

test("prints the audit mode, the database record and scan ran for each image", () => {
  const { publicLines } = runImageScan(runArgs, runDeps());
  expect(publicLines).toEqual([
    "Mode: audit. Nothing is refused.",
    "Database: schemaVersion v6.1.3, built 2027-01-09T12:00:00Z, from https://example.invalid/vulnerability-db.tar.zst.",
    "reference: scan ran",
  ]);
});

test("prints scan failed with the fixed cause when the database is out of date", () => {
  const { publicLines } = runImageScan(runArgs, runDeps({ db: ok(oldDb) }));
  expect(publicLines).toContain("reference: scan failed: database out of date");
});

test("prints scan failed with the fixed cause when the database is missing", () => {
  const { publicLines } = runImageScan(runArgs, runDeps({ db: exited(1) }));
  expect(publicLines).toContain("reference: scan failed: database missing");
});

test("prints scan failed with the fixed cause when the image is not readable", () => {
  const { publicLines } = runImageScan(runArgs, runDeps({ syft: exited(1) }));
  expect(publicLines).toContain("reference: scan failed: image not readable");
});

test("prints scan failed with the fixed cause when a tool is missing", () => {
  const { publicLines } = runImageScan(runArgs, runDeps({ syft: exited(127) }));
  expect(publicLines).toContain("reference: scan failed: tool missing");
});

test("prints scan failed with the fixed cause when the scan does not complete", () => {
  const { publicLines } = runImageScan(runArgs, runDeps({ syft: timedOut() }));
  expect(publicLines).toContain("reference: scan failed: scan incomplete");
});

test("reports scan incomplete for the scans after the whole run budget of eight minutes is used", () => {
  const targets = Array.from({ length: 8 }, (_, index) => `image-${index}`);
  const files = Object.fromEntries(
    targets.map((name) => [`out/${name}.spdx.json`, sbom]),
  );
  const deps = runDeps({
    files,
    syft: took(4 * 60_000, ok()),
    grype: took(4 * 60_000, ok(grypeWithFinding)),
  });
  const args = [
    ...targets.flatMap((name) => [
      "--target",
      `${name}=ghcr.io/corekraft/kore/${name}:v1`,
    ]),
    "--out",
    "out",
  ];
  const { publicLines } = runImageScan(args, deps);
  expect(publicLines).toContain("image-0: scan ran");
  for (const name of targets.slice(1)) {
    expect(publicLines).toContain(`${name}: scan failed: scan incomplete`);
  }
  expect(deps.calls.filter((call) => call.command === "syft")).toHaveLength(1);
});

test("keeps a finding's name and number out of the public output, and writes them only to the private report when asked", () => {
  const deps = runDeps();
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
  const exitWithFinding = main(runArgs, runDeps(), (line) =>
    withFinding.push(line),
  );
  const exitWithoutFinding = main(
    runArgs,
    runDeps({ grype: ok(grypeClean) }),
    (line) => withoutFinding.push(line),
  );
  expect(exitWithFinding).toBe(0);
  expect(exitWithoutFinding).toBe(exitWithFinding);
  expect(withFinding.join("\n")).not.toContain("CVE-2026-0001");
});

test("refuses no release in audit mode, even with a blocking finding", () => {
  const { verdict } = runImageScan(runArgs, runDeps());
  expect(verdict.mode).toBe("audit");
  expect(verdict.refuses).toBe(false);
  expect(verdict.blocking).toHaveLength(1);
});

test("writes one database record per image with schemaVersion, built and from, and no finding", () => {
  const deps = runDeps();
  runImageScan(runArgs, deps);
  const record = JSON.parse(deps.written["out/reference.database.json"]!);
  expect(record).toEqual({
    target: "reference",
    database: {
      schemaVersion: "v6.1.3",
      built: "2027-01-09T12:00:00Z",
      from: "https://example.invalid/vulnerability-db.tar.zst",
    },
  });
  expect(JSON.stringify(record)).not.toContain("CVE-2026-0001");
});

test("writes only the fixed cause for an image whose database is missing", () => {
  const deps = runDeps({ db: exited(1) });
  runImageScan(runArgs, deps);
  expect(JSON.parse(deps.written["out/reference.database.json"]!)).toEqual({
    target: "reference",
    database: { cause: "database missing" },
  });
});

test("keeps the scanner's output text out of the public log and records", () => {
  const marker = ["scanner", "output", "marker"].join("-");
  const deps = runDeps({
    syft: {
      code: 1,
      stdout: "",
      stderr: `${marker} image pull failed`,
      durationMs: 0,
    },
  });
  const { publicLines } = runImageScan(runArgs, deps);
  expect(publicLines.join("\n")).not.toContain(marker);
  for (const text of Object.values(deps.written)) {
    expect(text).not.toContain(marker);
  }
  expect(publicLines).toContain("reference: scan failed: image not readable");
});

test("updates the vulnerability database before reading its status", () => {
  const deps = runDeps();
  runImageScan(runArgs, deps);
  expect(
    deps.calls.slice(0, 2).map((call) => [call.command, call.args]),
  ).toEqual([
    ["grype", ["db", "update"]],
    ["grype", ["db", "status", "-o", "json"]],
  ]);
});

test("exits non-zero when a scan does not run", () => {
  expect(
    main(
      runArgs,
      runDeps({ syft: exited(1) }),
      () => {},
      () => {},
    ),
  ).not.toBe(0);
});

test("prints an actionable message for an unknown flag", () => {
  const errors: string[] = [];
  const exitCode = main(
    ["--bogus", "x"],
    runDeps(),
    () => {},
    (line) => errors.push(line),
  );
  expect(exitCode).toBe(2);
  expect(errors).toEqual([
    "No flag named --bogus. Pass --target name=reference and --out dir, and --report file for a private run.",
  ]);
});

test("reports a failed scan as scan incomplete when the scanner throws unexpected text", () => {
  const deps = runDeps();
  const run = deps.run.bind(deps);
  deps.run = (command, args, options) => {
    if (command === "syft") {
      throw new Error("secret scanner internal failure");
    }
    return run(command, args, options);
  };
  const { publicLines } = runImageScan(runArgs, deps);
  expect(publicLines).toContain("reference: scan failed: scan incomplete");
  expect(publicLines.join("\n")).not.toContain("secret scanner");
});

test("prints only the error name, code and phase for an unexpected failure, with no tool text, path or job log", () => {
  const marker = ["scanner", "output", "marker"].join("-");
  const deps = runDeps();
  const write = deps.write.bind(deps);
  deps.write = (path, text) => {
    if (path.endsWith(".database.json")) {
      throw Object.assign(new Error(`${marker} at /secret/path`), {
        name: "Error",
        code: "EACCES",
      });
    }
    write(path, text);
  };
  const errors: string[] = [];
  const exitCode = main(
    runArgs,
    deps,
    () => {},
    (line) => errors.push(line),
  );
  expect(exitCode).toBe(2);
  expect(errors).toEqual([
    "The image scan stopped unexpectedly during the record phase: Error EACCES. Fix the permissions, then run it again.",
  ]);
  expect(errors.join("\n")).not.toContain(marker);
  expect(errors.join("\n")).not.toContain("/secret/path");
  expect(errors.join("\n")).not.toContain("job log");
});

test("prints Error ENOSPC with its advice when the ignore file read stops on a full disk", () => {
  const deps = runDeps();
  deps.readText = () => {
    throw Object.assign(
      new Error("ENOSPC: no space left on device, open '/secret/path'"),
      { code: "ENOSPC" },
    );
  };
  const errors: string[] = [];
  const exitCode = main(
    runArgs,
    deps,
    () => {},
    (line) => errors.push(line),
  );
  expect(exitCode).toBe(2);
  expect(errors).toEqual([
    "The image scan stopped unexpectedly during the ignore file phase: Error ENOSPC. Free space on the disk, then run it again.",
  ]);
  expect(errors.join("\n")).not.toContain("/secret/path");
});

test("prints the database phase when the out folder cannot be created", () => {
  const deps = runDeps();
  deps.mkdir = () => {
    throw Object.assign(new Error("disk exploded at /secret/path"), {
      code: "EACCES",
    });
  };
  const errors: string[] = [];
  const exitCode = main(
    runArgs,
    deps,
    () => {},
    (line) => errors.push(line),
  );
  expect(exitCode).toBe(2);
  expect(errors).toEqual([
    "The image scan stopped unexpectedly during the database phase: Error EACCES. Fix the permissions, then run it again.",
  ]);
  expect(errors.join("\n")).not.toContain("/secret/path");
});
