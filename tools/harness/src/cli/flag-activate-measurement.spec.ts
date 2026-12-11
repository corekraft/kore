import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  activationProofWithRunGate,
  clearanceAccepted,
  clearanceProof,
  flagRequires,
  parseManifest,
  readManifestText,
  readOverlay,
  withFlagOn,
} from "../flag/index.js";
import { openLedger } from "./ledger-commands.js";
import { provenanceOn } from "./outcome-provenance.js";
import { activate } from "./flag-activate-command.js";
import { fakeContext, fakeLedger } from "./command-support.js";

vi.mock("../idea/index.js", () => ({ IdeaRepository: vi.fn() }));
vi.mock("./ledger-commands.js", () => ({ openLedger: vi.fn() }));
vi.mock("./outcome-provenance.js", () => ({ provenanceOn: vi.fn() }));
vi.mock("../flag/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flag/index.js")>()),
  activationProofWithRunGate: vi.fn(),
  clearanceAccepted: vi.fn(),
  clearanceProof: vi.fn(),
  flagRequires: vi.fn(),
  readManifestText: vi.fn(),
  parseManifest: vi.fn(),
  proofEnvironments: vi.fn(
    (_fs: unknown, _root: string, target: { environment: string }) =>
      Promise.resolve(target.environment),
  ),
  readOverlay: vi.fn(),
  runGateOn: vi.fn().mockResolvedValue(false),
  withFlagOn: vi.fn(),
}));

const FLAG = "review-delta";
const OVERLAY = "infra/environments/local/environment.yaml";
const NO_PROOF = { proof: undefined, refused: [] };
const FAILED = 1;

function overlay(environment: string, production = false) {
  return {
    environment,
    path: `infra/environments/${environment}/environment.yaml`,
    text: "",
    features: { [FLAG]: false },
    production,
  };
}

function manifestWith(kind: "feature" | "harness") {
  return [
    {
      name: FLAG,
      kind,
      applies: ["local"],
      requires: [],
      pending: false,
      notApplicable: [],
    },
  ];
}

function flagContext(
  json = false,
  options: Record<string, string> = { environment: "local" },
) {
  return fakeContext({ json, options, operand: FLAG });
}

beforeEach(() => {
  vi.mocked(readManifestText).mockResolvedValue("{}");
  vi.mocked(parseManifest).mockReturnValue(manifestWith("harness"));
  vi.mocked(flagRequires).mockResolvedValue([]);
  vi.mocked(readOverlay).mockResolvedValue(overlay("local"));
  vi.mocked(activationProofWithRunGate).mockResolvedValue(NO_PROOF);
  vi.mocked(withFlagOn).mockReturnValue("TURNED ON");
  vi.mocked(provenanceOn).mockResolvedValue(false);
  vi.mocked(clearanceProof).mockResolvedValue(undefined);
  vi.mocked(clearanceAccepted).mockResolvedValue(false);
});

describe("flag activate measures a harness flag in local", () => {
  it("turns the flag on with no verification outcome and records the measurement proof, with no idea", async () => {
    const { ledger, write } = fakeLedger();
    vi.mocked(openLedger).mockResolvedValue({ ledger });
    const { context, writeFile } = flagContext();
    expect(await activate.run(context)).toBe(0);
    expect(writeFile).toHaveBeenCalledWith(`/repo/${OVERLAY}`, "TURNED ON");
    const [input] = write.mock.calls[0] ?? [];
    expect(input).toMatchObject({
      kind: "flag.activated",
      label: `${FLAG}@local`,
      proof: "measurement",
    });
    expect(input).not.toHaveProperty("idea");
  });

  it("says in the text output that the flag is on for measurement, naming the measurement proof", async () => {
    const { ledger } = fakeLedger();
    vi.mocked(openLedger).mockResolvedValue({ ledger });
    const { context, out } = flagContext();
    await activate.run(context);
    expect(out()).toBe(
      "Flag review-delta is on in local for measurement, with no verification outcome yet; proof: measurement\n",
    );
  });

  it("names the measurement source in the JSON output, with no idea or proof path", async () => {
    const { ledger } = fakeLedger();
    vi.mocked(openLedger).mockResolvedValue({ ledger });
    const { context, out } = flagContext(true);
    await activate.run(context);
    expect(JSON.parse(out())).toEqual({
      flag: FLAG,
      environment: "local",
      source: "measurement",
    });
  });
});

describe("flag activate keeps every refusal that measuring does not lift", () => {
  it("refuses a feature flag in local with no outcome, leaving the overlay unchanged", async () => {
    vi.mocked(parseManifest).mockReturnValue(manifestWith("feature"));
    const { context, err, writeFile } = flagContext();
    expect(await activate.run(context)).toBe(FAILED);
    expect(err()).toContain(
      "No verification outcome records a live run or an owner waiver",
    );
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("refuses a harness flag in vps with no outcome, leaving the overlay unchanged", async () => {
    vi.mocked(readOverlay).mockResolvedValue(overlay("vps", true));
    const { context, err, writeFile } = flagContext(false, {
      environment: "vps",
    });
    expect(await activate.run(context)).toBe(FAILED);
    expect(err()).toContain("No verification outcome records a live run of");
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("refuses a harness flag in local when a live run was refused, naming the refusal", async () => {
    vi.mocked(activationProofWithRunGate).mockResolvedValue({
      proof: undefined,
      refused: [
        "docs/ideas/0001-proof.md: its main-lock charts differ from the release lock: cilium",
      ],
    });
    const { context, err, writeFile } = flagContext();
    expect(await activate.run(context)).toBe(FAILED);
    expect(err()).toContain(
      `No live run of ${FLAG} in local counts, so ${OVERLAY} is unchanged`,
    );
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("refuses a harness flag in local whose required flag is off, before measuring", async () => {
    vi.mocked(flagRequires).mockResolvedValue(["behind-main-notice"]);
    const { context, err, writeFile } = flagContext();
    expect(await activate.run(context)).toBe(FAILED);
    expect(err()).toContain("behind-main-notice");
    expect(writeFile).not.toHaveBeenCalled();
  });
});
