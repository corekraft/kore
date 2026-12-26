import { expect, test } from "vitest";
import { main } from "./image-scan-run.js";
import { fakeDeps, runArgs } from "./image-scan.fixtures.js";

const reportArgs = [...runArgs, "--report", "private/report.txt"];
const fixedLine =
  "The image scan stopped unexpectedly. Its message is not printed, because it can hold scanner output. Run it again with --report <file> on a private machine, then read that report file.";
const reportNotWrittenLine =
  "The image scan stopped unexpectedly, and the report file was not written. Run it again with --report <file> in a writable folder, then read that report file.";
const errorMarker = ["write", "error", "marker"].join("-");

function failingDeps() {
  const deps = fakeDeps({});
  deps.mkdir = () => {
    throw new Error("disk exploded at /secret/path");
  };
  return deps;
}

test("with --report, an unexpected error writes its message as one line to the report file", () => {
  const deps = failingDeps();
  main(
    reportArgs,
    deps,
    () => {},
    () => {},
  );
  const report = deps.written["private/report.txt"] ?? "";
  expect(report).toContain("disk exploded at /secret/path");
  expect(report.trimEnd().split("\n")).toHaveLength(1);
});

test("with --report, an unexpected error prints only the fixed line, without its message", () => {
  const deps = failingDeps();
  const errors: string[] = [];
  const exitCode = main(
    reportArgs,
    deps,
    () => {},
    (line) => errors.push(line),
  );
  expect(exitCode).toBe(2);
  expect(errors).toEqual([fixedLine]);
});

test("without --report, an unexpected error writes no file", () => {
  const deps = failingDeps();
  main(
    runArgs,
    deps,
    () => {},
    () => {},
  );
  expect(deps.written).toEqual({});
});

test("when the report file cannot be written, an unexpected error prints only the report-not-written line, naming no path, and exits 2", () => {
  const deps = failingDeps();
  deps.write = () => {
    throw new Error("EACCES: permission denied, /secret/path");
  };
  const errors: string[] = [];
  const exitCode = main(
    reportArgs,
    deps,
    () => {},
    (line) => errors.push(line),
  );
  expect(exitCode).toBe(2);
  expect(errors).toEqual([reportNotWrittenLine]);
  expect(errors[0]).not.toContain("/secret/path");
  expect(errors[0]).not.toContain("private/report.txt");
});

test("when the report write throws an error that is not from the file system, its message stays out of the printed lines", () => {
  const deps = failingDeps();
  deps.write = () => {
    throw new Error(`failed on ${errorMarker}`);
  };
  const errors: string[] = [];
  const exitCode = main(
    reportArgs,
    deps,
    () => {},
    (line) => errors.push(line),
  );
  expect(exitCode).toBe(2);
  expect(errors).toEqual([reportNotWrittenLine]);
  expect(errors.join("\n")).not.toContain(errorMarker);
});
