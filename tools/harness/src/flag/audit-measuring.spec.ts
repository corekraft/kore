import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Clock, FileSystem } from "../runtime/index.js";
import { measuringLine, proofAudit } from "./audit.js";
import { proofMeasuringRule } from "./measurement.js";
import type { Overlay } from "./overlay.js";
import { findProof } from "./proof.js";
import { proofEnvironments } from "./proof-names-switch.js";
import { readOverlays } from "./read-overlays.js";
import { fakeFileSystem } from "./flag-support.js";

vi.mock("../idea/index.js");
vi.mock("./proof-names-switch.js");
vi.mock("./read-overlays.js");
vi.mock("./proof.js");
vi.mock("./clearance.js");
vi.mock("./measurement.js");

const BASE = "/repo";
const fs: FileSystem = fakeFileSystem();
const clock: Clock = { now: () => new Date(0), sleep: () => Promise.resolve() };
const FLAG = "review-delta";
const LOCAL_PATH = "infra/environments/local/environment.yaml";

function overlayFor(environment: string, production = false): Overlay {
  return {
    environment,
    path: `infra/environments/${environment}/environment.yaml`,
    text: "",
    features: { [FLAG]: true },
    production,
  };
}

function overlays(...byEnvironment: Overlay[]): void {
  vi.mocked(readOverlays).mockResolvedValue(byEnvironment);
}

function measuringRuleAnswers(answer: boolean) {
  const rule = vi.fn(
    (_flag: string, _overlay: { environment: string; production?: boolean }) =>
      answer,
  );
  vi.mocked(proofMeasuringRule).mockResolvedValue(rule);
  return rule;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(proofEnvironments).mockImplementation((_fs, _root, overlay) =>
    Promise.resolve(overlay.environment),
  );
  vi.mocked(findProof).mockResolvedValue(undefined);
});

describe("proofAudit with a measuring rule", () => {
  it("lists a flag the rule measures, on with no outcome, as measuring and not as unproven", async () => {
    measuringRuleAnswers(true);
    overlays(overlayFor("local"));
    const audit = await proofAudit(fs, clock, BASE);
    expect(audit.unproven).toEqual([]);
    expect(audit.measuring).toEqual([
      {
        flag: FLAG,
        environment: "local",
        path: LOCAL_PATH,
        production: false,
      },
    ]);
  });

  it("keeps a flag the rule does not measure, on with no outcome, as unproven", async () => {
    measuringRuleAnswers(false);
    overlays(overlayFor("local"));
    const audit = await proofAudit(fs, clock, BASE);
    expect(audit.unproven.map((u) => u.flag)).toEqual([FLAG]);
    expect(audit.measuring).toEqual([]);
  });

  it("asks the rule about the flag and the overlay it is on in, and decides nothing itself", async () => {
    const rule = measuringRuleAnswers(false);
    overlays(overlayFor("vps", true));
    await proofAudit(fs, clock, BASE);
    expect(rule).toHaveBeenCalledWith(
      FLAG,
      expect.objectContaining({ environment: "vps", production: true }),
    );
  });

  it("does not list a flag with a verification outcome as measuring", async () => {
    measuringRuleAnswers(true);
    overlays(overlayFor("local"));
    vi.mocked(findProof).mockResolvedValue({
      idea: "0001",
      path: "docs/ideas/0001-proof.md",
      source: "live-run",
    });
    expect(await proofAudit(fs, clock, BASE)).toEqual({
      unproven: [],
      waived: [],
      measuring: [],
    });
  });

  it("does not list a flag under an owner waiver as measuring", async () => {
    measuringRuleAnswers(true);
    overlays(overlayFor("local"));
    vi.mocked(findProof).mockResolvedValue({
      idea: "0002",
      path: "docs/ideas/0002-waiver.md",
      source: "owner-waiver",
    });
    const audit = await proofAudit(fs, clock, BASE);
    expect(audit.measuring).toEqual([]);
    expect(audit.waived.map((w) => w.flag)).toEqual([FLAG]);
  });
});

describe("measuringLine", () => {
  it("says a measuring flag is not a violation, and that leaving local needs an outcome", () => {
    expect(
      measuringLine({
        flag: FLAG,
        environment: "local",
        path: LOCAL_PATH,
      }),
    ).toBe(
      `Flag ${FLAG} is on in local (${LOCAL_PATH}) for measurement, with no verification outcome yet. That is not a violation. Leaving local needs a verification outcome.`,
    );
  });
});
