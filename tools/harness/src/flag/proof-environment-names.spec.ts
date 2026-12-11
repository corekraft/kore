import { beforeEach, describe, expect, it, vi } from "vitest";
import { outcomeSection } from "../idea/index.js";
import { namedBy, namesOf } from "./environment-names.js";
import { fakeRepository, type FakeIdea } from "./flag-support.js";
import { activationProof } from "./activation-gate.js";
import { findProof } from "./proof.js";
import { readProofLock } from "./recorded-lock.js";
import { chartDifferences } from "./release-lock.js";

vi.mock("../idea/index.js");
vi.mock("./environment-names.js");
vi.mock("./recorded-lock.js");
vi.mock("./release-lock.js");

const FLAG = "openbao";
const NAMES = ["vps", "kore-vps"];
const PATH = "docs/ideas/0001-proof.md";

function section(fields: Record<string, string>): string {
  return [
    "## Outcome",
    "",
    ...Object.entries(fields).map(([key, value]) => `- ${key}: ${value}`),
  ].join("\n");
}

function liveRun(environment: string): FakeIdea {
  return {
    number: "0001",
    path: PATH,
    text: section({
      Result: "confirmed",
      Kind: "verification",
      Source: "live-run",
      Flag: FLAG,
      Environment: environment,
    }),
  };
}

beforeEach(() => {
  vi.mocked(outcomeSection).mockImplementation((text) =>
    text === "" ? undefined : text,
  );
  vi.mocked(namesOf).mockImplementation((environment) =>
    typeof environment === "string" ? [environment] : environment,
  );
  vi.mocked(namedBy).mockImplementation(
    (value, candidates) => value !== undefined && candidates.includes(value),
  );
  vi.mocked(readProofLock).mockReturnValue({ kind: "none" });
  vi.mocked(chartDifferences).mockReturnValue([]);
});

describe("findProof counts a live run recorded under the overlay's name or kubeContext", () => {
  it("counts a confirmed live run recorded under the kubeContext", async () => {
    const repo = fakeRepository([liveRun("kore-vps")]);
    expect(await findProof(repo, FLAG, NAMES)).toEqual({
      idea: "0001",
      path: PATH,
      source: "live-run",
    });
  });

  it("still counts a confirmed live run recorded under the overlay name", async () => {
    const repo = fakeRepository([liveRun("vps")]);
    expect(await findProof(repo, FLAG, NAMES)).toMatchObject({
      source: "live-run",
    });
  });

  it.each([
    ["the local kubeContext", "k3d-kore-local"],
    ["a near-miss of the kubeContext", "kore-vps-staging"],
    ["the local overlay name", "local"],
    ["an empty environment", ""],
  ])(
    "does not count a confirmed live run recorded under %s",
    async (_, env) => {
      const repo = fakeRepository([liveRun(env)]);
      expect(await findProof(repo, FLAG, NAMES)).toBeUndefined();
    },
  );

  it("does not count a kore-vps live run for an overlay that names no kubeContext", async () => {
    const repo = fakeRepository([liveRun("kore-vps")]);
    expect(await findProof(repo, FLAG, ["vps"])).toBeUndefined();
  });
});

describe("activationProof activates on a kore-vps live run and refuses one under another environment", () => {
  it("counts a kore-vps live run for the overlay", async () => {
    const counted = await activationProof(
      fakeRepository([liveRun("kore-vps")]),
      FLAG,
      NAMES,
      undefined,
      true,
    );
    expect(counted.proof).toMatchObject({ source: "live-run" });
  });

  it("refuses a live run under another environment without naming it as a refusal", async () => {
    const other = await activationProof(
      fakeRepository([liveRun("k3d-kore-local")]),
      FLAG,
      NAMES,
      undefined,
      true,
    );
    expect(other).toEqual({ proof: undefined, refused: [] });
  });
});
