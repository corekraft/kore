import { expect, it, vi } from "vitest";
import type { IdentityCommand } from "./identity-check.js";
import { IdentityOtherComparer } from "./identity-other.js";

const change = { path: "script.sh", before: "older", after: "newer" };
const context = (before: string, after: string) => ({
  base: "base",
  head: "head",
  readBlob: vi.fn().mockReturnValueOnce(before).mockReturnValueOnce(after),
});

it("does not count ast-grep diagnostics without a CST as proof", () => {
  const run = vi
    .fn<IdentityCommand>()
    .mockReturnValue("Error: invalid query\n");
  const input = "echo a # note\n";
  expect(() =>
    new IdentityOtherComparer(run).compare(change, context(input, "echo a\n")),
  ).toThrow(new Error("ast-grep did not return a bash syntax tree"));
  expect(run.mock.calls).toEqual([
    [
      "ast-grep",
      [
        "run",
        "--lang",
        "bash",
        `--pattern=${input}`,
        "--debug-query=cst",
        "--stdin",
      ],
      "",
      { output: "stderr", acceptExitCodes: [1, 8] },
    ],
  ]);
});

it("does not prove identity from ast-grep error recovery nodes", () => {
  const run = vi
    .fn<IdentityCommand>()
    .mockReturnValue(
      "Debug CST:\nsource_file (0,0)-(0,7)\n  ERROR (0,0)-(0,7)\n",
    );
  expect(() =>
    new IdentityOtherComparer(run).compare(
      { ...change, path: "broken.kt" },
      context("val n =", "val n =\n"),
    ),
  ).toThrow(
    Object.assign(new Error("ast-grep could not parse kotlin source"), {
      verdict: true,
    }),
  );
});

it("uses the image-policy chart's Rego v0 mode without dropping parsed metadata", () => {
  const run = vi
    .fn<IdentityCommand>()
    .mockReturnValueOnce('{"annotations":[{"title":"a"}]}')
    .mockReturnValueOnce('{"annotations":[{"title":"b"}]}');
  const path = "infra/charts/image-policy/policies/example.rego";
  const before = "package app\n# METADATA\n# title: a\nallow { true }\n";
  const after = before.replace("title: a", "title: b");
  expect(
    new IdentityOtherComparer(run).compare(
      { ...change, path },
      context(before, after),
    ),
  ).toBe("parsed Rego differs");
  const args = [
    "parse",
    "--format",
    "json",
    "--json-include=-comments",
    "--v0-compatible",
    "/dev/stdin",
  ];
  const pipe = ["-o", "pipefail", "-c", 'cat | opa "$@"', "opa", ...args];
  expect(run.mock.calls).toEqual([
    ["bash", pipe, before],
    ["bash", pipe, after],
  ]);
});

it("detects when removing a Dockerfile comment activates a parser directive", () => {
  const run = vi.fn<IdentityCommand>();
  const body = "# syntax=docker/dockerfile:1\nFROM scratch\n";
  expect(
    new IdentityOtherComparer(run).compare(
      { ...change, path: "Dockerfile" },
      context(`# note\n${body}`, body),
    ),
  ).toBe("text outside comments differs");
  expect(run.mock.calls).toEqual([]);
});

it("does not send a non-shell extensionless file to ast-grep", () => {
  const run = vi.fn<IdentityCommand>();
  expect(() =>
    new IdentityOtherComparer(run).compare(
      { ...change, path: "tools/kore/.husky/pre-commit" },
      context(
        "#!/usr/bin/env python\nprint('a')\n",
        "#!/usr/bin/env python\nprint('b')\n",
      ),
    ),
  ).toThrow(
    Object.assign(new Error("extensionless file has no shell shebang"), {
      verdict: true,
    }),
  );
  expect(run.mock.calls).toEqual([]);
});
