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
const manifestFile = "/repo/apps/agent-runtime/flags.yaml";
const repository = fakeRepository({ name: "nonprod" }, "/repo");
const fourNames = [
  "agent-runtime.sandbox-api",
  "agent-runtime.substrate",
  "agent-runtime.caller-tokens",
  "agent-runtime.start-waits",
  "agent-runtime.unknown-flags-warn",
];
const fourFalse = JSON.stringify({
  flags: Object.fromEntries(fourNames.map((name) => [name, false])),
});
const fourManifest = JSON.stringify({
  service: "agent-runtime",
  flags: fourNames.map((name) => ({ name, default: false })),
});

function fileHolds(text: string, manifest = fourManifest): void {
  vi.mocked(existsSync).mockImplementation(
    (path) => path === flagFile || path === manifestFile,
  );
  vi.mocked(readFileSync).mockImplementation((path) =>
    path === manifestFile ? manifest : text,
  );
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

test("a flag name that flags.yaml does not declare stops the render and names the file, the flag and the fix", () => {
  const typo = "agent-runtime.sandbox-apy";
  fileHolds(JSON.stringify({ flags: { [typo]: true } }));

  expect(() => flagFileValues(repository, "kore-agent-runtime")).toThrow(
    new RegExp(
      `${relativeFile.replaceAll(".", "\\.")}.*${typo.replaceAll(".", "\\.")}.*apps/agent-runtime/flags\\.yaml.*To fix:`,
    ),
  );
});

test("each flag name in every environment flag file passes the check", async () => {
  const actualFs = await vi.importActual<typeof import("node:fs")>("node:fs");
  const root = new URL("../../../../", import.meta.url);
  const manifest = actualFs.readFileSync(
    new URL("apps/agent-runtime/flags.yaml", root),
    "utf8",
  );
  const environmentFiles = actualFs
    .readdirSync(new URL("infra/environments/", root))
    .map(
      (environment) =>
        new URL(
          `infra/environments/${environment}/flags/agent-runtime.json`,
          root,
        ),
    )
    .filter((url) => actualFs.existsSync(url));
  expect(environmentFiles.length).toBeGreaterThan(0);

  for (const url of environmentFiles) {
    const parsed = JSON.parse(actualFs.readFileSync(url, "utf8")) as {
      flags: Record<string, unknown>;
    };
    for (const name of Object.keys(parsed.flags)) {
      fileHolds(JSON.stringify({ flags: { [name]: true } }), manifest);
      expect(flagFileValues(repository, "kore-agent-runtime")).toEqual([
        flagFile,
      ]);
    }
  }
});
