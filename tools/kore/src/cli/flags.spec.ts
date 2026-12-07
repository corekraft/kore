import { readFile } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import {
  boolFlag,
  parseArgs,
  requireEnvironment,
  stringFlag,
  throwawayAdminPasswordOption,
} from "./flags.js";

vi.mock("node:fs/promises");

const password = "throwaway-value-123";

test("parseArgs keeps --key=value and --key value pairs, standalone flags, and positional arguments", () => {
  const parsed = parseArgs([
    "app",
    "reference",
    "--environment=staging",
    "--json",
    "--output",
    "rendered",
  ]);
  expect(parsed.positional).toEqual(["app", "reference"]);
  expect(parsed.flags).toEqual(
    new Map<string, string | boolean>([
      ["environment", "staging"],
      ["json", true],
      ["output", "rendered"],
    ]),
  );
});

test("parseArgs treats a flag followed by another flag as standalone, never as taking that flag's name as its value", () => {
  const parsed = parseArgs(["--json", "--environment", "local"]);
  expect(parsed.flags.get("json")).toBe(true);
  expect(parsed.flags.get("environment")).toBe("local");
});

test("stringFlag returns the value of a flag that carries one, and nothing for a standalone flag", () => {
  const parsed = parseArgs(["--environment=staging", "--json"]);
  expect(stringFlag(parsed, "environment")).toBe("staging");
  expect(stringFlag(parsed, "json")).toBeUndefined();
  expect(stringFlag(parsed, "missing")).toBeUndefined();
});

test("boolFlag is true only for a standalone flag, never for a flag that carries a value", () => {
  const parsed = parseArgs(["--json", "--environment=staging"]);
  expect(boolFlag(parsed, "json")).toBe(true);
  expect(boolFlag(parsed, "environment")).toBe(false);
  expect(boolFlag(parsed, "missing")).toBe(false);
});

test("requireEnvironment returns the named environment", () => {
  expect(requireEnvironment(parseArgs(["--environment=staging"]))).toBe(
    "staging",
  );
});

test("requireEnvironment refuses a missing --environment and a bare --environment with no value", () => {
  const message = "--environment is required for mutating commands";
  expect(() => requireEnvironment(parseArgs([]))).toThrow(message);
  expect(() => requireEnvironment(parseArgs(["--environment"]))).toThrow(
    message,
  );
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(readFile).mockResolvedValue(`${password}\n`);
});

test("throwawayAdminPasswordOption gives no password and reads no stdin when the flag is absent", async () => {
  expect(await throwawayAdminPasswordOption(parseArgs(["--offline"]))).toEqual(
    {},
  );
  expect(readFile).not.toHaveBeenCalled();
});

test("throwawayAdminPasswordOption reads the password from stdin and drops exactly one trailing newline", async () => {
  vi.mocked(readFile).mockResolvedValue(`${password}\n\n`);
  expect(
    await throwawayAdminPasswordOption(
      parseArgs(["--offline", "--throwaway-admin-password-stdin"]),
    ),
  ).toEqual({ throwawayAdminPassword: `${password}\n` });
  expect(readFile).toHaveBeenCalledWith("/dev/stdin", "utf8");
});

test("throwawayAdminPasswordOption refuses the flag without --offline before it reads stdin", async () => {
  await expect(
    throwawayAdminPasswordOption(
      parseArgs(["--throwaway-admin-password-stdin"]),
    ),
  ).rejects.toThrow("--throwaway-admin-password-stdin needs --offline");
  expect(readFile).not.toHaveBeenCalled();
});

test("throwawayAdminPasswordOption refuses a password given as a value, since the flag takes it on stdin", async () => {
  await expect(
    throwawayAdminPasswordOption(
      parseArgs(["--offline", `--throwaway-admin-password-stdin=${password}`]),
    ),
  ).rejects.toThrow("--throwaway-admin-password-stdin takes no value");
  expect(readFile).not.toHaveBeenCalled();
});

test("throwawayAdminPasswordOption refuses an empty password from stdin", async () => {
  vi.mocked(readFile).mockResolvedValue("\n");
  await expect(
    throwawayAdminPasswordOption(
      parseArgs(["--offline", "--throwaway-admin-password-stdin"]),
    ),
  ).rejects.toThrow("--throwaway-admin-password-stdin read an empty password");
});
