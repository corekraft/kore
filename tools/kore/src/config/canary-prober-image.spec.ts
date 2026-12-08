import { beforeEach, expect, test, vi } from "vitest";
import { canaryProberImageErrors } from "./canary-prober-image.js";
import { featureEnabled } from "./features.js";
import type { Repository } from "./types.js";

vi.mock("./features.js");

function repositoryWith(...names: string[]): Repository {
  return {
    environment: { name: "local" },
    approved: { images: names.map((name) => ({ name })) },
  } as unknown as Repository;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(featureEnabled).mockImplementation(
    (_environment, flag) => flag === "canary-prober",
  );
});

test("with canary-prober on and no approved canary-prober image, validation refuses and names the file to approve it in", () => {
  expect(canaryProberImageErrors(repositoryWith("kore-backup"))).toStrictEqual([
    "canary-prober has no approved image in infra/catalog/approved-images.yaml: approve its release digest there",
  ]);
});

test("with canary-prober on and an approved canary-prober image, validation reports nothing", () => {
  expect(
    canaryProberImageErrors(repositoryWith("kore-backup", "canary-prober")),
  ).toStrictEqual([]);
});

test("with canary-prober off, a missing canary-prober image is no error", () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  expect(canaryProberImageErrors(repositoryWith())).toStrictEqual([]);
});
