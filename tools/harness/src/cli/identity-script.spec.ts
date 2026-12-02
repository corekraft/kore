import { expect, it, vi } from "vitest";
import type { IdentityCommand } from "./identity-check.js";
import { IdentityScriptComparer } from "./identity-script.js";

it.each([
  ["const value = 1;\n", null],
  ["const value = 2;\n", "esbuild output differs"],
])("compares esbuild stdout byte for byte against %j", (after, reason) => {
  const run = vi
    .fn<IdentityCommand>()
    .mockReturnValueOnce("const value = 1;\n")
    .mockReturnValueOnce(after);
  const readBlob = vi
    .fn()
    .mockReturnValueOnce("/*! notice */\nconst value: number = 1;")
    .mockReturnValueOnce("const value: number = 2;");
  const comparer = new IdentityScriptComparer(run, "/pinned/esbuild");
  expect(
    comparer.compare(
      { path: "dir/sample.ts", before: "old", after: "new" },
      { base: "base", head: "head", readBlob },
    ),
  ).toBe(reason);
  expect(readBlob.mock.calls).toEqual([["old"], ["new"]]);
  const args = [
    "--loader=ts",
    "--legal-comments=none",
    "--sourcefile=dir/sample.ts",
  ];
  const install = "esbuild is not installed; run npm ci --prefix tools/harness";
  expect(run.mock.calls).toEqual([
    [
      "/pinned/esbuild",
      args,
      "/*! notice */\nconst value: number = 1;",
      install,
    ],
    ["/pinned/esbuild", args, "const value: number = 2;", install],
  ]);
});
