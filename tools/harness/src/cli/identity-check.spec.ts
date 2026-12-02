import { expect, it, vi } from "vitest";
import {
  IdentityCheck,
  IdentityVerdictError,
  type IdentityComparer,
} from "./identity-check.js";

const base = "a".repeat(40);
const head = "b".repeat(40);
const before = "c".repeat(40);
const after = "d".repeat(40);

it("checks both committed blobs with the matching comparer and reports every unproven path", () => {
  const run = vi
    .fn<(command: string, args: string[], input?: string) => string>()
    .mockReturnValueOnce(`${base}\n`)
    .mockReturnValueOnce(`${head}\n`)
    .mockReturnValueOnce(
      `:100644 100644 ${before} ${after} M\0some path.yml\0` +
        `:100644 100644 ${before} ${after} M\0changed.sh\0` +
        `:000000 100644 ${"0".repeat(40)} ${after} A\0added.yml\0`,
    )
    .mockReturnValueOnce("name: cat # note\n")
    .mockReturnValueOnce("name: cat\n");
  const language = vi.fn((path: string) =>
    path.endsWith(".yml") ? "yaml" : null,
  );
  const compare = vi.fn<IdentityComparer["compare"]>(
    (_change, { readBlob }) => {
      expect(readBlob(before)).toBe("name: cat # note\n");
      expect(readBlob(after)).toBe("name: cat\n");
      return null;
    },
  );
  expect(
    new IdentityCheck(run, [{ language, compare }]).check("base", "head"),
  ).toEqual({
    files: [
      { path: "some path.yml", result: "identical", language: "yaml" },
      {
        path: "changed.sh",
        result: "unsupported",
        language: null,
        reason: "no identity comparer for this path",
      },
      {
        path: "added.yml",
        result: "different",
        language: "yaml",
        reason: "not a content-only change to an existing regular file",
      },
    ],
  });
  expect(compare.mock.calls).toEqual([
    [
      { path: "some path.yml", before, after },
      { base, head, readBlob: expect.any(Function) },
    ],
  ]);
  expect(run.mock.calls.slice(-2)).toEqual([
    ["git", ["--no-replace-objects", "cat-file", "blob", before]],
    ["git", ["--no-replace-objects", "cat-file", "blob", after]],
  ]);
});

it("keeps checking after a comparer reports a difference or cannot parse a file", () => {
  const run = vi
    .fn()
    .mockReturnValueOnce(base)
    .mockReturnValueOnce(head)
    .mockReturnValueOnce(
      `:100644 100644 ${before} ${after} M\0bad.yml\0:100644 100644 ${before} ${after} M\0changed.yml\0`,
    );
  const compare = vi
    .fn()
    .mockImplementationOnce(() => {
      throw new IdentityVerdictError("parse failed");
    })
    .mockReturnValueOnce("parsed values differ");
  const language = vi.fn().mockReturnValue("yaml");
  expect(
    new IdentityCheck(run, [{ language, compare }]).check("base", "head"),
  ).toEqual({
    files: [
      {
        path: "bad.yml",
        result: "unsupported",
        language: "yaml",
        reason: "parse failed",
      },
      {
        path: "changed.yml",
        result: "different",
        language: "yaml",
        reason: "parsed values differ",
      },
    ],
  });
});

it("rethrows an error a comparer raises that is not an expected verdict", () => {
  const run = vi
    .fn()
    .mockReturnValueOnce(base)
    .mockReturnValueOnce(head)
    .mockReturnValueOnce(
      `:100644 100644 ${before} ${after} M\0bug.yml\0:100644 100644 ${before} ${after} M\0changed.yml\0`,
    );
  const compare = vi.fn().mockImplementationOnce(() => {
    throw new TypeError("cannot read properties of undefined");
  });
  const language = vi.fn().mockReturnValue("yaml");
  expect(() =>
    new IdentityCheck(run, [{ language, compare }]).check("base", "head"),
  ).toThrow(TypeError);
  expect(compare).toHaveBeenCalledTimes(1);
});

it("rethrows a plain error a comparer raises instead of reporting it as a verdict", () => {
  const run = vi
    .fn()
    .mockReturnValueOnce(base)
    .mockReturnValueOnce(head)
    .mockReturnValueOnce(`:100644 100644 ${before} ${after} M\0bug.yml\0`);
  const compare = vi.fn().mockImplementationOnce(() => {
    throw new Error("comparer lost its input");
  });
  const language = vi.fn().mockReturnValue("yaml");
  expect(() =>
    new IdentityCheck(run, [{ language, compare }]).check("base", "head"),
  ).toThrow("comparer lost its input");
});

it("filters changed paths literally before invoking any comparer", () => {
  const run = vi
    .fn()
    .mockReturnValueOnce(base)
    .mockReturnValueOnce(head)
    .mockReturnValueOnce(
      `:100644 100644 ${before} ${after} M\0a[1].json\0:100644 100644 ${before} ${after} M\0a1.json\0`,
    );
  const compare = vi.fn().mockReturnValue(null);
  const language = vi.fn().mockReturnValue("json");
  expect(
    new IdentityCheck(run, [{ language, compare }]).check("base", "head", [
      "a[1].json",
    ]),
  ).toEqual({
    files: [{ path: "a[1].json", result: "identical", language: "json" }],
  });
  expect(language.mock.calls).toEqual([["a[1].json"]]);
});

it("reports a path the template split proves identical without asking a per-file comparer", () => {
  const run = vi
    .fn<(command: string, args: string[], input?: string) => string>()
    .mockReturnValueOnce(`${base}\n`)
    .mockReturnValueOnce(`${head}\n`)
    .mockReturnValueOnce(
      `:000000 100644 ${"0".repeat(40)} ${after} A\0charts/app/templates/cert.yaml\0`,
    );
  const compare = vi.fn<IdentityComparer["compare"]>(() => "different");
  const split = {
    proven: vi.fn(() => new Set(["charts/app/templates/cert.yaml"])),
  };
  expect(
    new IdentityCheck(run, [{ language: () => "helm", compare }], split).check(
      "base",
      "head",
      ["charts/app/templates/cert.yaml"],
    ),
  ).toEqual({
    files: [
      {
        path: "charts/app/templates/cert.yaml",
        result: "identical",
        language: "helm",
      },
    ],
  });
  expect(compare).not.toHaveBeenCalled();
  expect(split.proven).toHaveBeenCalledWith(
    [
      {
        path: "charts/app/templates/cert.yaml",
        beforeMode: "000000",
        afterMode: "100644",
        before: "0".repeat(40),
        after,
        status: "A",
      },
    ],
    { base, head, readBlob: expect.any(Function) },
  );
});
