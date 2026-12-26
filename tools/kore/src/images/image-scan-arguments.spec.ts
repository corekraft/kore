import { expect, test } from "vitest";
import { ArgumentError, parseArguments } from "./image-scan-arguments.js";

test("reads each target, the out folder and the report file", () => {
  expect(
    parseArguments([
      "--target",
      "reference=ghcr.io/corekraft/kore/reference:v1.2.3",
      "--out",
      "out",
      "--report",
      "private/report.md",
    ]),
  ).toEqual({
    targets: [
      {
        name: "reference",
        reference: "ghcr.io/corekraft/kore/reference:v1.2.3",
      },
    ],
    outDir: "out",
    reportFile: "private/report.md",
  });
});

test("keeps the equals signs of a reference that has them", () => {
  const { targets } = parseArguments([
    "--target",
    "reference=ghcr.io/corekraft/kore/reference@sha256=abc",
    "--out",
    "out",
  ]);
  expect(targets[0]).toEqual({
    name: "reference",
    reference: "ghcr.io/corekraft/kore/reference@sha256=abc",
  });
});

test("refuses a target with no reference, and writes the form to use", () => {
  expect(() =>
    parseArguments(["--target", "reference", "--out", "out"]),
  ).toThrow(ArgumentError);
  expect(() =>
    parseArguments(["--target", "reference", "--out", "out"]),
  ).toThrow(
    "Write it as --target reference=ghcr.io/corekraft/kore/reference:v1.2.3.",
  );
});

test("refuses a flag it does not know, and names the flags to pass", () => {
  expect(() => parseArguments(["--bogus", "x"])).toThrow(
    "No flag named --bogus. Pass --target name=reference and --out dir, and --report file for a private run.",
  );
});

test("refuses a scan with no target or no out folder, and says to pass both", () => {
  const message =
    "The image scan needs at least one --target and an --out directory. Pass both, then run it again.";
  expect(() => parseArguments(["--out", "out"])).toThrow(message);
  expect(() =>
    parseArguments([
      "--target",
      "reference=ghcr.io/corekraft/kore/reference:v1",
    ]),
  ).toThrow(message);
});
