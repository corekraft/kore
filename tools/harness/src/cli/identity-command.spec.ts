import { spawnSync, type SpawnSyncReturns } from "node:child_process";
import { expect, it, vi } from "vitest";
import { runIdentityCommand } from "./identity-command.js";

vi.mock("node:child_process", () => ({ spawnSync: vi.fn() }));

function processResult(
  overrides: Partial<SpawnSyncReturns<string>> = {},
): SpawnSyncReturns<string> {
  return {
    pid: 0,
    output: [],
    status: 0,
    signal: null,
    stdout: "",
    stderr: "",
    ...overrides,
  };
}

it("names the missing tool and how to install it", () => {
  vi.mocked(spawnSync).mockReturnValue(
    processResult({
      status: null,
      error: Object.assign(new Error("spawn yq ENOENT"), { code: "ENOENT" }),
    }),
  );
  expect(() => runIdentityCommand("yq", ["-o=json", "-"])).toThrow(
    new Error("yq is not installed; run mise install yq"),
  );
});

it("names the npm install command when the pinned esbuild binary is missing", () => {
  vi.mocked(spawnSync).mockReturnValue(
    processResult({
      status: null,
      error: Object.assign(new Error("spawn esbuild ENOENT"), {
        code: "ENOENT",
      }),
    }),
  );
  const message = "esbuild is not installed; run npm ci --prefix tools/harness";
  expect(() =>
    runIdentityCommand(
      "tools/harness/node_modules/.bin/esbuild",
      [],
      "",
      message,
    ),
  ).toThrow(new Error(message));
});

it("reports the full failed command and only the first stderr line", () => {
  vi.mocked(spawnSync).mockReturnValue(
    processResult({
      status: 1,
      stderr:
        "Error: yaml: line 2: did not find expected key\r\nMore diagnostics\n",
    }),
  );
  expect(() =>
    runIdentityCommand("yq", ["-o=json", "-I=0", "sort_keys(..)", "-"]),
  ).toThrow(
    new Error(
      "yq -o=json -I=0 sort_keys(..) - failed (exit 1): Error: yaml: line 2: did not find expected key",
    ),
  );
});

it("names the signal and command even when there is no stderr", () => {
  vi.mocked(spawnSync).mockReturnValue(
    processResult({ status: null, signal: "SIGTERM" }),
  );
  expect(() => runIdentityCommand("yq", ["-o=json", "-"])).toThrow(
    new Error("yq -o=json - failed (SIGTERM)"),
  );
});

it("streams the input and returns stdout without reformatting it", () => {
  vi.mocked(spawnSync).mockReturnValue(processResult({ stdout: '{"a":1}\n' }));
  expect(runIdentityCommand("yq", ["-"], "a: 1\n")).toBe('{"a":1}\n');
  expect(vi.mocked(spawnSync).mock.calls).toEqual([
    [
      "yq",
      ["-"],
      { input: "a: 1\n", encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
    ],
  ]);
});
