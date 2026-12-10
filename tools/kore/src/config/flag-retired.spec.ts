import { beforeEach, expect, test, vi } from "vitest";
import { fakeEnvironment, fakeRepository } from "./config-support.js";
import { flagManifestErrors } from "./flag-manifest.js";
import type { FlagManifest, Repository } from "./types.js";
import { committedEnvironment } from "./provider.js";

vi.mock("./provider.js", () => ({ committedEnvironment: vi.fn() }));

beforeEach(() => {
  vi.mocked(committedEnvironment).mockReset().mockReturnValue("local");
});

const RETIRED = "loop-owner-stop";

const manifest: FlagManifest = {
  flags: [
    {
      name: RETIRED,
      kind: "harness",
      applies: ["local"],
      retired: true,
    },
  ],
};

function localWith(features: Record<string, boolean>): Repository {
  return fakeRepository({
    flags: manifest,
    environment: fakeEnvironment({ name: "local", features }),
  });
}

test("accepts a retired harness flag that the local overlay keeps true", () => {
  expect(flagManifestErrors(localWith({ [RETIRED]: true }))).toEqual([]);
});

test("refuses a retired harness flag whose local overlay entry is not true, and names the flag and the overlay", () => {
  const errors = flagManifestErrors(localWith({ [RETIRED]: false }));

  expect(errors).toEqual([
    `flag ${RETIRED} is retired but the local overlay sets it to false; keep it true, so an older harness bundle still reads it on, or remove the retirement mark`,
  ]);
});

test("refuses a retired mark that is not true or false", () => {
  const errors = flagManifestErrors(
    fakeRepository({
      flags: {
        flags: [
          {
            name: RETIRED,
            kind: "harness",
            applies: ["local"],
            retired: "yes" as unknown as boolean,
          },
        ],
      },
      environment: fakeEnvironment({
        name: "local",
        features: { [RETIRED]: true },
      }),
    }),
  );

  expect(errors).toEqual([`flag ${RETIRED} retired must be true or false`]);
});

test("refuses a retired harness flag with no local overlay entry, saying no value is set", () => {
  const errors = flagManifestErrors(localWith({}));

  expect(errors).toEqual([
    `flag ${RETIRED} is retired but the local overlay sets it to no value; keep it true, so an older harness bundle still reads it on, or remove the retirement mark`,
  ]);
});

test("refuses a retired flag that is not a harness flag", () => {
  const errors = flagManifestErrors(
    fakeRepository({
      flags: {
        flags: [
          {
            name: "ingress-agentgateway",
            kind: "feature",
            applies: ["local"],
            retired: true,
          },
        ],
      },
      environment: fakeEnvironment({
        name: "local",
        features: { "ingress-agentgateway": true },
      }),
    }),
  );

  expect(errors).toEqual([
    "flag ingress-agentgateway is marked retired but is a feature flag; only a harness flag keeps its entries after retirement. Remove the retired mark from ingress-agentgateway in infra/catalog/flags.yaml, then rerun.",
  ]);
});

test("checks the local overlay only, so another environment without the entry passes", () => {
  const errors = flagManifestErrors(
    fakeRepository({
      flags: manifest,
      environment: fakeEnvironment({ name: "vps", features: {} }),
    }),
  );

  expect(errors).toEqual([]);
});
