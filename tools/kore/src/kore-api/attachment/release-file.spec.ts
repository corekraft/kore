import { expect, test, vi } from "vitest";
import { flagsYamlOf, type ReleaseFileReader } from "./release-file.js";

const RELEASE_DIGEST = "sha256:release";
const RELEASE_FLAGS = "service: leads\nflags: []\n";
const HEAD_FLAGS = "service: leads\nflags:\n  - name: new-head-flag\n";

function releaseReader(files: Record<string, Record<string, string>>) {
  const read = vi.fn<ReleaseFileReader["read"]>(
    async (digest, path) => files[digest]?.[path],
  );
  return { read } satisfies ReleaseFileReader;
}

test("the flags text is the text of the release, not the text at the repository head", async () => {
  const reader = releaseReader({
    [RELEASE_DIGEST]: { "flags.yaml": RELEASE_FLAGS },
    HEAD: { "flags.yaml": HEAD_FLAGS },
  });
  expect(await flagsYamlOf(reader, RELEASE_DIGEST)).toBe(RELEASE_FLAGS);
});

test("the flags text is read from the digest given, and from no other revision", async () => {
  const reader = releaseReader({
    [RELEASE_DIGEST]: { "flags.yaml": RELEASE_FLAGS },
    HEAD: { "flags.yaml": HEAD_FLAGS },
  });
  await flagsYamlOf(reader, RELEASE_DIGEST);
  expect(reader.read).toHaveBeenCalledTimes(1);
  expect(reader.read).toHaveBeenCalledWith(RELEASE_DIGEST, "flags.yaml");
});

test("a release with no flags.yaml refuses, and the error says how to add the file", async () => {
  const reader = releaseReader({ [RELEASE_DIGEST]: {} });
  await expect(flagsYamlOf(reader, RELEASE_DIGEST)).rejects.toThrow(
    "The release has no flags.yaml. Add flags.yaml to the app and release again.",
  );
});
