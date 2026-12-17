import { beforeEach, expect, test, vi } from "vitest";
import { appliedFlags } from "./flag-manifest.js";
import { committedEnvironment } from "./provider.js";
import type { FlagManifest } from "./types.js";

vi.mock("./provider.js", () => ({ committedEnvironment: vi.fn() }));

beforeEach(() => {
  vi.mocked(committedEnvironment).mockReset().mockReturnValue("local");
});

const manifest: FlagManifest = {
  flags: [
    {
      name: "app-delivery",
      kind: "feature",
      applies: ["local", "vps", "managed-example", "nonprod", "prod"],
    },
    {
      name: "golden-path-app-images",
      kind: "feature",
      applies: ["local", "vps"],
    },
    {
      name: "local-only-flag",
      kind: "feature",
      applies: ["local"],
    },
  ],
};

test("a flag that lists nonprod applies to nonprod, and a flag that lists only local does not", () => {
  expect(appliedFlags(manifest, "nonprod")).toEqual(["app-delivery"]);
});

test("a flag that lists prod applies to prod, and a flag that lists only local does not", () => {
  expect(appliedFlags(manifest, "prod")).toEqual(["app-delivery"]);
});

test("a flag that does not list nonprod or prod does not apply to either, so an overlay cannot name it there", () => {
  expect(appliedFlags(manifest, "nonprod")).not.toContain(
    "golden-path-app-images",
  );
  expect(appliedFlags(manifest, "prod")).not.toContain(
    "golden-path-app-images",
  );
});
