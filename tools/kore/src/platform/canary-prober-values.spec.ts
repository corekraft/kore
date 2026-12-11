import { beforeEach, expect, test, vi } from "vitest";
import {
  featureEnabled,
  platformPlan,
  type PlatformPlan,
  type Repository,
} from "../config/index.js";
import { canaryProberHelmArgs } from "./canary-prober-values.js";
import { fakeComponent } from "./platform-support.js";

vi.mock("../config/index.js");

const image = `ghcr.io/corekraft/kore/canary-prober@sha256:${"a".repeat(64)}`;
const prober = fakeComponent({ name: "kore-canary-prober" });

function repositoryWith(...images: { name: string; image: string }[]) {
  return {
    environment: { name: "local" },
    approved: { images },
  } as unknown as Repository;
}

const repository = repositoryWith(
  { name: "kore-backup", image: "ghcr.io/corekraft/kore/kore-backup@sha256:0" },
  { name: "canary-prober", image },
);

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(featureEnabled).mockImplementation(
    (_environment, flag) => flag === "canary-prober",
  );
  vi.mocked(platformPlan).mockReturnValue({
    domain: "kore.internal",
  } as PlatformPlan);
});

test("with canary-prober on, the prober is handed its approved image and the canary suborg's page address on the environment's domain", () => {
  expect(canaryProberHelmArgs(repository, prober)).toStrictEqual([
    "--set-string",
    `image=${image}`,
    "--set-string",
    "baseURL=https://undercurrent.canary.kore.internal/",
  ]);
  expect(platformPlan).toHaveBeenCalledWith(repository.environment);
});

test("with canary-prober off and an approved image, the prober is handed the same image and page address as with it on", () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  expect(canaryProberHelmArgs(repository, prober)).toStrictEqual([
    "--set-string",
    `image=${image}`,
    "--set-string",
    "baseURL=https://undercurrent.canary.kore.internal/",
  ]);
});

test("with canary-prober off and no approved canary-prober image, the prober is handed nothing and that is not an error", () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  expect(canaryProberHelmArgs(repositoryWith(), prober)).toStrictEqual([]);
});

test("no other component is handed the prober's values", () => {
  const other = fakeComponent({ name: "kore-platform-backstage" });
  expect(canaryProberHelmArgs(repository, other)).toStrictEqual([]);
});

test("with canary-prober on and no approved canary-prober image, the install is refused, naming the file to approve it in", () => {
  expect(() => canaryProberHelmArgs(repositoryWith(), prober)).toThrow(
    new Error(
      "canary-prober has no approved image in infra/catalog/approved-images.yaml: approve its release digest there",
    ),
  );
});
