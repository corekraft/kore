import { readFile } from "node:fs/promises";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { writeAppSecret } from "../security/index.js";
import type { CommandContext } from "./context.js";
import type { ParsedArgs } from "./flags.js";
import { appSecretCommand } from "./commands-app-secret.js";
import { print } from "./output.js";

vi.mock("node:fs/promises");
vi.mock("../security/index.js");
vi.mock("./output.js");
vi.mock("./flags.js", () => ({
  stringFlag: (args: ParsedArgs, name: string) => args.flags.get(name),
}));

const value = "value-under-test";
const result = {
  secretPath: "infra/environments/nonprod/secrets/api-key.enc.yaml",
  secretSha256: "d".repeat(64),
  sealedPath: "infra/environments/nonprod/sealed/external/api-key.yaml",
  sealedSha256: "e".repeat(64),
};
const flags = {
  environment: "nonprod",
  service: "undercurrent",
  entry: "canary/undercurrent/api-key",
  name: "api-key",
};

function contextWith(
  parsedFlags: Record<string, string | true>,
  positional: string[] = [],
): CommandContext {
  return {
    parsed: { positional, flags: new Map(Object.entries(parsedFlags)) },
    repository: {},
    runner: {},
    json: false,
  } as unknown as CommandContext;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(readFile).mockResolvedValue(`${value}\n`);
  vi.mocked(writeAppSecret).mockResolvedValue(result);
});

afterEach(() => {
  Object.defineProperty(process.stdin, "isTTY", {
    value: undefined,
    configurable: true,
  });
});

test("refuses a value in argv or in a --value flag, and never echoes the value", async () => {
  for (const context of [
    contextWith(flags, [value]),
    contextWith({ ...flags, value }),
  ]) {
    const error = await appSecretCommand(context).catch((caught) => caught);
    expect(String(error.message)).toContain("takes no value in argv");
    expect(String(error.message)).not.toContain(value);
  }
  expect(writeAppSecret).not.toHaveBeenCalled();
});

test("names each required flag that is missing, so the caller can supply it", async () => {
  for (const flag of Object.keys(flags)) {
    const rest = Object.fromEntries(
      Object.entries(flags).filter(([key]) => key !== flag),
    );
    await expect(appSecretCommand(contextWith(rest))).rejects.toThrow(
      `--${flag}`,
    );
  }
  expect(writeAppSecret).not.toHaveBeenCalled();
});

test("reads the value from stdin, drops one trailing line ending, and encrypts it for the named entry", async () => {
  await appSecretCommand(contextWith(flags));
  expect(readFile).toHaveBeenCalledWith("/dev/stdin", "utf8");
  expect(writeAppSecret).toHaveBeenCalledWith(
    {},
    {},
    {
      service: "undercurrent",
      entry: "canary/undercurrent/api-key",
      name: "api-key",
      value,
    },
  );
});

test("prints only the written path and the SHA-256 of the ciphertext file, never a digest of the value", async () => {
  expect(await appSecretCommand(contextWith(flags))).toBe(0);
  expect(print).toHaveBeenCalledTimes(1);
  expect(print).toHaveBeenCalledWith(result, false);
});

test("refuses a terminal on stdin, so the value is never typed where it shows", async () => {
  Object.defineProperty(process.stdin, "isTTY", {
    value: true,
    configurable: true,
  });
  await expect(appSecretCommand(contextWith(flags))).rejects.toThrow(
    "stdin is a terminal",
  );
  expect(readFile).not.toHaveBeenCalled();
  expect(writeAppSecret).not.toHaveBeenCalled();
});
