import { describe, expect, it, vi } from "vitest";
import { HostUpdateReadError } from "./read-error.js";
import { readRolloutRelease } from "./rollout-release.js";

const REPO = "corekraft/kore";
const RELEASE_PATH = `repos/${REPO}/releases/latest`;

const CHART_ASSET = {
  name: "platform-charts.lock.json",
  digest: "sha256:1111",
};
const IMAGE_ASSET = {
  name: "platform-images.lock.json",
  digest: "sha256:2222",
};

const release = (overrides: Record<string, unknown> = {}) => ({
  tag_name: "v1.4.0",
  assets: [CHART_ASSET, IMAGE_ASSET],
  ...overrides,
});

const readingAs = (answer: unknown) =>
  vi.fn(async (): Promise<unknown> => answer);

describe("readRolloutRelease", () => {
  it("reads only the newest release, and downloads no file", async () => {
    const get = readingAs(release());
    await readRolloutRelease(get, REPO);
    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith(RELEASE_PATH, "the newest release");
  });

  it("gives the tag and the digests of the two lock assets", async () => {
    await expect(
      readRolloutRelease(readingAs(release()), REPO),
    ).resolves.toEqual({
      tag: "v1.4.0",
      chartsLockDigest: "sha256:1111",
      imagesLockDigest: "sha256:2222",
    });
  });

  it("takes each digest by its asset name, whatever the order of the assets", async () => {
    const answer = release({ assets: [IMAGE_ASSET, CHART_ASSET] });
    await expect(readRolloutRelease(readingAs(answer), REPO)).resolves.toEqual({
      tag: "v1.4.0",
      chartsLockDigest: "sha256:1111",
      imagesLockDigest: "sha256:2222",
    });
  });

  it("refuses a release with no chart lock asset", async () => {
    const answer = release({ assets: [IMAGE_ASSET] });
    await expect(readRolloutRelease(readingAs(answer), REPO)).rejects.toThrow(
      HostUpdateReadError,
    );
    await expect(readRolloutRelease(readingAs(answer), REPO)).rejects.toThrow(
      "platform-charts.lock.json",
    );
  });

  it("refuses a release with no image lock asset", async () => {
    const answer = release({ assets: [CHART_ASSET] });
    await expect(readRolloutRelease(readingAs(answer), REPO)).rejects.toThrow(
      "platform-images.lock.json",
    );
  });

  it("refuses a lock asset that has no digest", async () => {
    const answer = release({
      assets: [CHART_ASSET, { name: "platform-images.lock.json" }],
    });
    await expect(readRolloutRelease(readingAs(answer), REPO)).rejects.toThrow(
      HostUpdateReadError,
    );
  });

  it.each(["1.4.0", "v1.4", "v1.4.0-rc1", "release-2", ""])(
    "refuses the tag %j, which is not vX.Y.Z",
    async (tag) => {
      const answer = release({ tag_name: tag });
      await expect(readRolloutRelease(readingAs(answer), REPO)).rejects.toThrow(
        HostUpdateReadError,
      );
    },
  );

  it("refuses an answer that is not a release", async () => {
    await expect(
      readRolloutRelease(readingAs({ message: "Not Found" }), REPO),
    ).rejects.toThrow(HostUpdateReadError);
  });

  it("passes a read error from the getter through unchanged", async () => {
    const failure = new HostUpdateReadError("could not read");
    const get = vi.fn(async (): Promise<unknown> => {
      throw failure;
    });
    await expect(readRolloutRelease(get, REPO)).rejects.toBe(failure);
  });
});
