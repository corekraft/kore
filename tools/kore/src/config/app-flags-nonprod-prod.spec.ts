import { beforeEach, expect, test, vi } from "vitest";
import { appliedFlags, requiredFlags } from "./flag-manifest.js";
import { committedEnvironment } from "./provider.js";
import type { FlagManifest } from "./types.js";

vi.mock("./provider.js", () => ({ committedEnvironment: vi.fn() }));

beforeEach(() => {
  vi.mocked(committedEnvironment).mockReset().mockReturnValue("local");
});

const manifest: FlagManifest = {
  flags: [
    {
      name: "golden-path-app-images",
      kind: "feature",
      applies: ["local", "vps", "nonprod", "prod"],
      requires: ["platform-argocd-delivery"],
    },
    {
      name: "suborg-image-policy",
      kind: "feature",
      applies: ["local", "vps", "managed-example", "nonprod", "prod"],
      requires: ["suborg-tenancy"],
    },
    {
      name: "local-only-flag",
      kind: "feature",
      applies: ["local"],
    },
  ],
};

test("the flags that list nonprod are the ones applied to nonprod, in manifest order, and a flag that lists only local is left out", () => {
  expect(appliedFlags(manifest, "nonprod")).toEqual([
    "golden-path-app-images",
    "suborg-image-policy",
  ]);
});

test("a flag that lists prod applies to prod, and a flag that lists only local does not", () => {
  expect(appliedFlags(manifest, "prod")).toEqual([
    "golden-path-app-images",
    "suborg-image-policy",
  ]);
});

test("the requirements of a flag read back the flags it names, and a flag that names none reads back none", () => {
  expect(requiredFlags(manifest, "suborg-image-policy")).toEqual([
    "suborg-tenancy",
  ]);
  expect(requiredFlags(manifest, "local-only-flag")).toEqual([]);
});
