import { beforeEach, describe, expect, it, vi } from "vitest";
import { IdeaRepository, outcomeSection } from "../idea/index.js";
import type { Clock, FileSystem } from "../runtime/index.js";
import { proofAudit } from "./audit.js";
import {
  fakeFileSystem,
  fakeRepository,
  type FakeIdea,
} from "./flag-support.js";
import { outcomeEnvironments, readOverlay } from "./overlay.js";
import { activationProof, findProof } from "./proof.js";

vi.mock("../idea/index.js");

const BASE = "/repo";
const FLAG = "openbao";
const VPS_PATH = "infra/environments/vps/environment.yaml";
const VPS_CONTEXT = "kore-vps";
const clock: Clock = { now: () => new Date(0), sleep: () => Promise.resolve() };

function overlayText(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    kubeContext: VPS_CONTEXT,
    production: true,
    features: { [FLAG]: true },
    ...overrides,
  });
}

function vpsFileSystem(text = overlayText()): FileSystem {
  return fakeFileSystem({ [`${BASE}/${VPS_PATH}`]: text });
}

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
    path: "docs/ideas/0001-proof.md",
    text: section({
      Result: "confirmed",
      Kind: "verification",
      Source: "live-run",
      Flag: FLAG,
      Environment: environment,
    }),
  };
}

function repositoryWith(ideas: FakeIdea[]): void {
  vi.mocked(IdeaRepository).mockImplementation(function RepositoryFake() {
    return fakeRepository(ideas);
  } as unknown as typeof IdeaRepository);
}

beforeEach(() => {
  vi.mocked(outcomeSection).mockImplementation((text) =>
    text === "" ? undefined : text,
  );
});

describe("outcomeEnvironments", () => {
  it("names the vps overlay by its own name and its kubeContext", async () => {
    const overlay = await readOverlay(vpsFileSystem(), BASE, "vps");
    expect(outcomeEnvironments(overlay)).toEqual(["vps", VPS_CONTEXT]);
  });

  it.each([
    ["an empty kubeContext", { kubeContext: "" }],
    ["no kubeContext", { kubeContext: undefined }],
    ["a kubeContext that is not text", { kubeContext: 7 }],
  ])(
    "names the overlay only by its own name for %s, so no outcome is matched by an unset name",
    async (_, overrides) => {
      const overlay = await readOverlay(
        vpsFileSystem(overlayText(overrides)),
        BASE,
        "vps",
      );
      expect(outcomeEnvironments(overlay)).toEqual(["vps"]);
    },
  );
});

describe("a kore-vps live run for the vps overlay (#3174)", () => {
  const names = ["vps", VPS_CONTEXT];

  it("counts a confirmed live run recorded under the kubeContext", async () => {
    const repo = fakeRepository([liveRun(VPS_CONTEXT)]);
    expect(await findProof(repo, FLAG, names)).toEqual({
      idea: "0001",
      path: "docs/ideas/0001-proof.md",
      source: "live-run",
    });
  });

  it("still counts a confirmed live run recorded under the overlay name", async () => {
    const repo = fakeRepository([liveRun("vps")]);
    expect(await findProof(repo, FLAG, names)).toMatchObject({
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
      expect(await findProof(repo, FLAG, names)).toBeUndefined();
    },
  );

  it("does not count a kore-vps live run for an overlay with no kubeContext", async () => {
    const repo = fakeRepository([liveRun(VPS_CONTEXT)]);
    expect(await findProof(repo, FLAG, ["vps"])).toBeUndefined();
  });

  it("activates on a kore-vps live run and refuses one under another environment", async () => {
    const counted = await activationProof(
      fakeRepository([liveRun(VPS_CONTEXT)]),
      FLAG,
      names,
      undefined,
      true,
    );
    expect(counted.proof).toMatchObject({ source: "live-run" });
    const other = await activationProof(
      fakeRepository([liveRun("k3d-kore-local")]),
      FLAG,
      names,
      undefined,
      true,
    );
    expect(other).toEqual({ proof: undefined, refused: [] });
  });
});

describe("flag audit counts a kore-vps live run for the vps overlay (#3174)", () => {
  it("passes a true vps flag that has a kore-vps live run", async () => {
    repositoryWith([liveRun(VPS_CONTEXT)]);
    expect(await proofAudit(vpsFileSystem(), clock, BASE)).toEqual({
      unproven: [],
      waived: [],
    });
  });

  it("lists a true vps flag whose only live run is under another environment", async () => {
    repositoryWith([liveRun("k3d-kore-local")]);
    expect(await proofAudit(vpsFileSystem(), clock, BASE)).toEqual({
      unproven: [
        {
          flag: FLAG,
          environment: "vps",
          path: VPS_PATH,
          production: true,
        },
      ],
      waived: [],
    });
  });
});
