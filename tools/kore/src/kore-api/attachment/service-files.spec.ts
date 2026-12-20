import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { beforeEach, expect, test, vi } from "vitest";
import { flagsYamlOf, type ReleaseFileReader } from "./release-file.js";
import { fileServiceFiles } from "./service-files.js";

vi.mock("node:fs/promises");
vi.mock("./release-file.js");

const ROOT = "/repo";
const RELEASE_DIGEST = "sha256:release";

function releaseReader(): ReleaseFileReader {
  return { read: vi.fn(async () => undefined) };
}

function fileError(code: string): Error {
  return Object.assign(new Error(code), { code });
}

beforeEach(() => {
  vi.clearAllMocks();
});

test("reads a service record from under the root, as text", async () => {
  const record = '{"metadata":{"name":"orders"}}';
  vi.mocked(readFile).mockResolvedValue(record as never);
  const files = fileServiceFiles(ROOT, releaseReader(), RELEASE_DIGEST);

  await expect(files.read("infra/services/orders.yaml")).resolves.toBe(record);
  expect(readFile).toHaveBeenCalledWith(
    join(ROOT, "infra/services/orders.yaml"),
    "utf8",
  );
});

test("answers no text for a service record that is not there", async () => {
  vi.mocked(readFile).mockRejectedValue(fileError("ENOENT"));
  const files = fileServiceFiles(ROOT, releaseReader(), RELEASE_DIGEST);

  await expect(
    files.read("infra/services/orders.yaml"),
  ).resolves.toBeUndefined();
});

test("rethrows a read failure that is not a missing file", async () => {
  const denied = fileError("EACCES");
  vi.mocked(readFile).mockRejectedValue(denied);
  const files = fileServiceFiles(ROOT, releaseReader(), RELEASE_DIGEST);

  await expect(files.read("infra/services/orders.yaml")).rejects.toBe(denied);
});

test("reads the flags of the release it is given, and answers that the flags file is there", async () => {
  vi.mocked(flagsYamlOf).mockResolvedValue("service: orders\nflags: []\n");
  const releases = releaseReader();
  const files = fileServiceFiles(ROOT, releases, RELEASE_DIGEST);

  await expect(files.hasFlagsFile("orders")).resolves.toBe(true);
  expect(flagsYamlOf).toHaveBeenCalledWith(releases, RELEASE_DIGEST);
});

test("refuses a release with no flags.yaml, with the fix that flagsYamlOf names", async () => {
  const refusal =
    "The release has no flags.yaml. Add flags.yaml to the app and release again.";
  vi.mocked(flagsYamlOf).mockRejectedValue(new Error(refusal));
  const files = fileServiceFiles(ROOT, releaseReader(), RELEASE_DIGEST);

  await expect(files.hasFlagsFile("orders")).rejects.toThrow(refusal);
});
