import { readFile } from "node:fs/promises";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { writeAppSecret } from "../security/index.js";
import type { CommandContext } from "./context.js";
import { parseArgs } from "./flags.js";
import { appSecretCommand } from "./commands-app-secret.js";

vi.mock("node:fs/promises");
vi.mock("../security/index.js");

const value = "value-under-test";
const digest = "d".repeat(64);
const repository = {} as CommandContext["repository"];

const required = [
  "--environment",
  "nonprod",
  "--service",
  "undercurrent",
  "--entry",
  "canary/undercurrent/api-key",
  "--name",
  "api-key",
];

function contextWith(args: string[]): CommandContext {
  return {
    command: "app-secret",
    action: undefined,
    parsed: parseArgs(args),
    repository,
    runner: {} as CommandContext["runner"],
    environmentName: "nonprod",
    json: false,
  } as unknown as CommandContext;
}

let log: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(readFile).mockResolvedValue(`${value}\n`);
  vi.mocked(writeAppSecret).mockResolvedValue(digest);
  log = vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
  log.mockRestore();
  Object.defineProperty(process.stdin, "isTTY", {
    value: undefined,
    configurable: true,
  });
});

test("refuses a value in argv, names stdin as the way in, and never echoes the value", async () => {
  await expect(
    appSecretCommand(contextWith([...required, value])),
  ).rejects.toThrow("takes no value in argv");
  await expect(
    appSecretCommand(contextWith([...required, value])),
  ).rejects.toThrow("on stdin");
  await expect(
    appSecretCommand(contextWith([...required, value])),
  ).rejects.not.toThrow(value);
  expect(writeAppSecret).not.toHaveBeenCalled();
});

test("refuses a --value flag, because the value never comes through a flag", async () => {
  await expect(
    appSecretCommand(contextWith([...required, "--value", value])),
  ).rejects.toThrow("takes no value in argv");
  expect(writeAppSecret).not.toHaveBeenCalled();
});

test("names each flag that is missing, so the caller can supply it", async () => {
  for (const flag of ["--environment", "--service", "--entry", "--name"]) {
    const at = required.indexOf(flag);
    const args = required.filter(
      (_, index) => index !== at && index !== at + 1,
    );
    await expect(appSecretCommand(contextWith(args))).rejects.toThrow(flag);
  }
  expect(writeAppSecret).not.toHaveBeenCalled();
});

test("reads the value from stdin, drops one trailing line ending, and encrypts it for the named entry", async () => {
  await appSecretCommand(contextWith(required));
  expect(readFile).toHaveBeenCalledWith("/dev/stdin", "utf8");
  expect(writeAppSecret).toHaveBeenCalledWith(repository, expect.anything(), {
    service: "undercurrent",
    entry: "canary/undercurrent/api-key",
    name: "api-key",
    value,
  });
});

test("prints only the digest of the value and nothing else", async () => {
  expect(await appSecretCommand(contextWith(required))).toBe(0);
  expect(log).toHaveBeenCalledTimes(1);
  expect(log).toHaveBeenCalledWith(digest);
});

test("refuses a terminal on stdin, so the value is never typed where it shows", async () => {
  Object.defineProperty(process.stdin, "isTTY", {
    value: true,
    configurable: true,
  });
  await expect(appSecretCommand(contextWith(required))).rejects.toThrow(
    "stdin is a terminal",
  );
  expect(readFile).not.toHaveBeenCalled();
  expect(writeAppSecret).not.toHaveBeenCalled();
});
