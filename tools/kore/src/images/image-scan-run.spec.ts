import { expect, test } from "vitest";
import {
  main,
  minimumFreeBytes,
  minimumFreeGiB,
  runImageScan,
} from "./image-scan-run.js";
import { ScanFailure } from "./image-scan-spawn.js";
import {
  exited,
  fakeDeps,
  grypeClean,
  ok,
  runArgs,
} from "./image-scan.fixtures.js";

const scannerMarker = ["scanner", "output", "marker"].join("-");
const databaseMarker = ["database", "output", "marker"].join("-");
const brokenTarget = [
  "--target",
  "broken=ghcr.io/corekraft/kore/broken:v1.0.0",
];

test("writes one record per target with the database it used, and no finding", () => {
  const deps = fakeDeps({});
  runImageScan(runArgs, deps);
  expect(JSON.parse(deps.written["out/reference.json"]!)).toEqual({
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

test("an error from one scan fails only that target, and the other scans run", () => {
  const deps = fakeDeps({});
  const run = deps.run.bind(deps);
  deps.run = (command, args, options) => {
    if (args.includes("docker:ghcr.io/corekraft/kore/broken:v1.0.0")) {
      throw new ScanFailure("spawn exploded");
    }
    return run(command, args, options);
  };
  const { publicLines } = runImageScan([...runArgs, ...brokenTarget], deps);
  expect(publicLines).toContain("broken: scan failed: scan incomplete");
  expect(publicLines).toContain("reference: scan ran");
});

test("a database check that cannot start fails only the database, the other scans run, and its error output stays out", () => {
  const deps = fakeDeps({});
  const run = deps.run.bind(deps);
  deps.run = (command, args, options) => {
    if (args[0] === "db") {
      throw new ScanFailure(`${databaseMarker} could not start`);
    }
    return run(command, args, options);
  };
  const printed: string[] = [];
  const errors: string[] = [];
  const exitCode = main(
    [...runArgs, "--report", "private/report.md"],
    deps,
    (line) => printed.push(line),
    (line) => errors.push(line),
  );
  expect(exitCode).toBe(1);
  expect(printed).toContain("reference: scan failed: scan incomplete");
  expect(JSON.parse(deps.written["out/reference.json"]!).database).toEqual({
    cause: "scan incomplete",
  });
  expect(printed.join("\n")).not.toContain(databaseMarker);
  expect(errors.join("\n")).not.toContain(databaseMarker);
  for (const [path, text] of Object.entries(deps.written)) {
    if (path !== "private/report.md") {
      expect(text).not.toContain(databaseMarker);
    }
  }
  expect(deps.written["private/report.md"]).toContain(databaseMarker);
});

test("an error that is not a scan failure stops the run and prints one fixed line, without its message", () => {
  const deps = fakeDeps({});
  const run = deps.run.bind(deps);
  deps.run = (command, args, options) => {
    if (args.includes("docker:ghcr.io/corekraft/kore/broken:v1.0.0")) {
      throw new Error("bug at /secret/path");
    }
    return run(command, args, options);
  };
  const errors: string[] = [];
  const exitCode = main(
    [...runArgs, ...brokenTarget],
    deps,
    () => {},
    (line) => errors.push(line),
  );
  expect(exitCode).toBe(2);
  expect(errors).toHaveLength(1);
  expect(errors[0]).not.toContain("bug at");
  expect(errors[0]).toContain("--report");
});

test("exits with a code other than zero when a scan does not run", () => {
  expect(
    main(
      runArgs,
      fakeDeps({ syft: exited(1) }),
      () => {},
      () => {},
    ),
  ).not.toBe(0);
});

test("runs no scanner when the out folder has less than the minimum free space, and exits 0", () => {
  const deps = fakeDeps({ freeBytes: minimumFreeBytes - 1 });
  const printed: string[] = [];
  const exitCode = main(runArgs, deps, (line) => printed.push(line));
  expect(deps.calls).toEqual([]);
  expect(exitCode).toBe(0);
  expect(printed).toEqual([
    "Mode: audit. Nothing is refused.",
    "Database: not read.",
    `The out folder has less than ${minimumFreeGiB} GiB free, so no scan ran. Free space in the out folder, then run again.`,
    "reference: scan failed: scan incomplete",
  ]);
  expect(JSON.parse(deps.written["out/reference.json"]!)).toEqual({
    target: "reference",
    database: { cause: "scan incomplete" },
    scan: { cause: "scan incomplete" },
  });
});

function runKeepingMarker(
  deps: ReturnType<typeof fakeDeps>,
  marker: string,
): void {
  const printed: string[] = [];
  const errors: string[] = [];
  main(
    [...runArgs, "--report", "private/report.md"],
    deps,
    (line) => printed.push(line),
    (line) => errors.push(line),
  );
  expect(printed.join("\n")).not.toContain(marker);
  expect(errors.join("\n")).not.toContain(marker);
  for (const [path, text] of Object.entries(deps.written)) {
    if (path !== "private/report.md") {
      expect(text).not.toContain(marker);
    }
  }
  expect(deps.written["private/report.md"]).toContain(marker);
}

test("keeps the scanner's error output out of the printed lines, the error stream and the records", () => {
  runKeepingMarker(
    fakeDeps({
      syft: {
        code: 1,
        stdout: "",
        stderr: `${scannerMarker} image pull failed`,
        durationMs: 0,
      },
    }),
    scannerMarker,
  );
});

test("keeps the database check's error output out of the printed lines, the error stream and the records", () => {
  runKeepingMarker(
    fakeDeps({
      db: {
        code: 1,
        stdout: "",
        stderr: `${databaseMarker} no database`,
        durationMs: 0,
      },
    }),
    databaseMarker,
  );
});

test("writes a record with the cause of a failed scan from the fixed list, and no problem text", () => {
  const deps = fakeDeps({ syft: exited(1) });
  runImageScan(runArgs, deps);
  expect(JSON.parse(deps.written["out/reference.json"]!)).toEqual({
    target: "reference",
    database: {
      schemaVersion: "v6.1.3",
      built: "2027-01-09T12:00:00Z",
      from: "https://example.invalid/vulnerability-db.tar.zst",
    },
    scan: { cause: "image not readable" },
  });
});

test("writes a record with the cause of a database that cannot be read, and no problem text", () => {
  const deps = fakeDeps({ db: exited(1) });
  runImageScan(runArgs, deps);
  const record = JSON.parse(deps.written["out/reference.json"]!);
  expect(record.database).toEqual({ cause: "database missing" });
  expect(record).not.toHaveProperty("problem");
});

test("prints one fixed line for an unexpected error, without its message, and asks for the report flag", () => {
  const deps = fakeDeps({});
  deps.mkdir = () => {
    throw new Error("disk exploded at /secret/path");
  };
  const errors: string[] = [];
  const exitCode = main(
    runArgs,
    deps,
    () => {},
    (line) => errors.push(line),
  );
  expect(exitCode).toBe(2);
  expect(errors).toHaveLength(1);
  expect(errors[0]).not.toContain("disk exploded");
  expect(errors[0]).toContain("--report");
  expect(errors[0]).toContain("private machine");
});

test("prints the message of an argument error, because the message names the fix", () => {
  const errors: string[] = [];
  const exitCode = main(
    ["--bogus", "x"],
    fakeDeps({}),
    () => {},
    (line) => errors.push(line),
  );
  expect(exitCode).toBe(2);
  expect(errors[0]).toContain("No flag named --bogus");
});
