import { existsSync } from "node:fs";
import { expect, test, vi } from "vitest";

type Context = { parentURL?: string };
type NextResolve = (specifier: string, context: unknown) => unknown;
type ResolveHook = (
  specifier: string,
  context: Context,
  nextResolve: NextResolve,
) => unknown;

const kept = vi.hoisted(() => ({
  hooks: undefined as { resolve: ResolveHook } | undefined,
}));

vi.mock("node:module", () => ({
  registerHooks: vi.fn((hooks: { resolve: ResolveHook }) => {
    kept.hooks = hooks;
  }),
}));

vi.mock("node:fs", () => ({
  existsSync: vi.fn(),
}));

await import("./image-scan-loader.js");

function resolveHook(
  specifier: string,
  context: Context,
  nextResolve: NextResolve,
): unknown {
  if (kept.hooks === undefined) {
    throw new Error("image-scan-loader did not register its resolve hook");
  }
  return kept.hooks.resolve(specifier, context, nextResolve);
}

const context = {
  parentURL: "file:///repo/tools/kore/src/images/entry.js",
};

test("a relative .js specifier resolves to the .ts file beside it when that file exists", () => {
  vi.mocked(existsSync).mockReturnValue(true);
  const nextResolve = vi.fn();

  resolveHook("./image-scan-ignore.js", context, nextResolve);

  expect(nextResolve.mock.calls).toEqual([
    ["file:///repo/tools/kore/src/images/image-scan-ignore.ts", context],
  ]);
});

test("a relative .js specifier resolves to itself when the .ts file does not exist", () => {
  vi.mocked(existsSync).mockReturnValue(false);
  const nextResolve = vi.fn();

  resolveHook("./image-scan-ignore.js", context, nextResolve);

  expect(nextResolve.mock.calls).toEqual([["./image-scan-ignore.js", context]]);
});

test("a package specifier resolves to itself", () => {
  const nextResolve = vi.fn();

  resolveHook("some-package", context, nextResolve);

  expect(nextResolve.mock.calls).toEqual([["some-package", context]]);
});

test("a specifier with no parent URL resolves to itself", () => {
  const noParent = {};
  const nextResolve = vi.fn();

  resolveHook("./image-scan-ignore.js", noParent, nextResolve);

  expect(nextResolve.mock.calls).toEqual([
    ["./image-scan-ignore.js", noParent],
  ]);
});
