import { existsSync, readFileSync } from "node:fs";
import { beforeEach, expect, test, vi } from "vitest";
import { flagFileValues } from "./agent-runtime-flag-file.js";
import { fakeRepository } from "./platform-support.js";

vi.mock("node:fs", () => ({
  existsSync: vi.fn(),
  readFileSync: vi.fn(),
}));

const relativeFile = "infra/environments/nonprod/flags/agent-runtime.json";
const flagFile = `/repo/${relativeFile}`;
const repository = fakeRepository({ name: "nonprod" }, "/repo");
const fourFalse = JSON.stringify({
  flags: {
    "agent-runtime.sandbox-api": false,
    "agent-runtime.substrate": false,
    "agent-runtime.caller-tokens": false,
    "agent-runtime.start-waits": false,
  },
});

function fileHolds(text: string): void {
  vi.mocked(existsSync).mockImplementation((path) => path === flagFile);
  vi.mocked(readFileSync).mockImplementation(() => text);
}

beforeEach(() => {
  vi.mocked(existsSync).mockReset();
  vi.mocked(readFileSync).mockReset();
});

test("the service gets no values file when its environment has no flag file", () => {
  vi.mocked(existsSync).mockReturnValue(false);

  expect(flagFileValues(repository, "kore-agent-runtime")).toEqual([]);
});

test("the service gets the flag file of its environment as its values file", () => {
  fileHolds(fourFalse);

  expect(flagFileValues(repository, "kore-agent-runtime")).toEqual([flagFile]);
});

test("a release other than the service gets no flag file, even when the file exists", () => {
  fileHolds(fourFalse);

  expect(flagFileValues(repository, "kore-config-delivery")).toEqual([]);
});

test("a flag file without a flags object stops the render and names the file and the fix", () => {
  fileHolds('{"enabled":{"agent-runtime.substrate":true}}');

  expect(() => flagFileValues(repository, "kore-agent-runtime")).toThrow(
    new RegExp(`${relativeFile.replaceAll(".", "\\.")}.*To fix:`),
  );
});

test("a flag with a value that is not true or false stops the render and names the flag", () => {
  fileHolds('{"flags":{"agent-runtime.substrate":"yes"}}');

  expect(() => flagFileValues(repository, "kore-agent-runtime")).toThrow(
    /agent-runtime\.substrate.*true or false/,
  );
});

test("a flag file that is not JSON stops the render and names the file", () => {
  fileHolds("flags: none");

  expect(() => flagFileValues(repository, "kore-agent-runtime")).toThrow(
    relativeFile,
  );
});

test("a flag file with a key other than flags stops the render and names the key", () => {
  fileHolds(`{"flags":${fourFalse.slice(9, -1)},"extra":1}`);

  expect(() => flagFileValues(repository, "kore-agent-runtime")).toThrow(
    /"extra".*To fix:/,
  );
});
