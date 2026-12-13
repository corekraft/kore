import { readFile } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import { lockedTemplateImages } from "./golden-path-delivery-template-images.js";
import { fakeRepository } from "./platform-support.js";

vi.mock("node:fs/promises");

const digest = (c: string) => `sha256:${c.repeat(64)}`;
const repository = fakeRepository();

function lockWith(entries: Record<string, unknown>) {
  vi.mocked(readFile).mockResolvedValue(JSON.stringify({ entries }));
}

const validEntries = {
  "static-frontend": { image: "ghcr.io/o/fe", digest: digest("1") },
  "kotlin-bff": { image: "ghcr.io/o/bff", digest: digest("2") },
};

beforeEach(() => {
  lockWith(validEntries);
});

test("returns the image and digest of each template from the lock file", async () => {
  await expect(
    lockedTemplateImages(repository, "template.lock.json"),
  ).resolves.toEqual(validEntries);
  expect(readFile).toHaveBeenCalledWith("template.lock.json", "utf8");
});

test("refuses a missing lock path, naming the flag to pass", async () => {
  await expect(lockedTemplateImages(repository, undefined)).rejects.toThrow(
    "--platform-template-lock <file> is required while platform-argocd-delivery is on in local; pass the template-images.lock.json attached to the release",
  );
  expect(readFile).not.toHaveBeenCalled();
});

test("refuses a lock file that cannot be read, naming the file", async () => {
  vi.mocked(readFile).mockRejectedValue(new Error("ENOENT"));

  await expect(lockedTemplateImages(repository, "gone.json")).rejects.toThrow(
    /^--platform-template-lock gone\.json must be the template-images\.lock\.json of a release: /,
  );
});

test("refuses a lock file that is not JSON, naming the file", async () => {
  vi.mocked(readFile).mockResolvedValue("not json");

  await expect(lockedTemplateImages(repository, "bad.json")).rejects.toThrow(
    /^--platform-template-lock bad\.json must be/,
  );
});

test("refuses a template with no image, naming it", async () => {
  lockWith({
    ...validEntries,
    "kotlin-bff": { digest: digest("2") },
  });

  await expect(lockedTemplateImages(repository, "t.json")).rejects.toThrow(
    "template image lock: kotlin-bff needs an image; pass the template-images.lock.json of the release that published it",
  );
});

test("refuses a tag in place of a digest, naming the template", async () => {
  lockWith({
    ...validEntries,
    "static-frontend": { image: "ghcr.io/o/fe", digest: "latest" },
  });

  await expect(lockedTemplateImages(repository, "t.json")).rejects.toThrow(
    "template image lock: static-frontend digest must be sha256:<64 hex>, never a tag; republish the release",
  );
});

test("reports every bad template together", async () => {
  lockWith({});

  await expect(lockedTemplateImages(repository, "t.json")).rejects.toThrow(
    /static-frontend needs an image[\s\S]*kotlin-bff needs an image/,
  );
});
