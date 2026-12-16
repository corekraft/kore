import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  activationProofWithRunGate,
  clearanceProof,
  flagRequires,
  measurementAccepted,
  measuringRule,
  parseManifest,
  readManifestText,
  readOverlay,
  withFlagOn,
} from "../flag/index.js";
import { openLedger } from "./ledger-commands.js";
import { noOutcomeMessage } from "./flag-activate-messages.js";
import { provenanceOn } from "./outcome-provenance.js";
import { activate } from "./flag-activate-command.js";
import { recordedLabels } from "./flag-activation-records.js";
import { fakeContext, fakeLedger, NOW } from "./command-support.js";

vi.mock("../idea/index.js", () => ({ IdeaRepository: vi.fn() }));
vi.mock("./ledger-commands.js", () => ({ openLedger: vi.fn() }));
vi.mock("./flag-activation-records.js", () => ({ recordedLabels: vi.fn() }));
vi.mock("./flag-activate-messages.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./flag-activate-messages.js")>()),
  noOutcomeMessage: vi.fn(),
}));
vi.mock("./outcome-provenance.js", () => ({ provenanceOn: vi.fn() }));
vi.mock("../flag/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flag/index.js")>()),
  activationProofWithRunGate: vi.fn(),
  clearanceAccepted: vi.fn(() => Promise.resolve(false)),
  clearanceProof: vi.fn(),
  exitAfterCleanupTicket: vi.fn(() => Promise.resolve(0)),
  flagRequires: vi.fn(),
  measurementAccepted: vi.fn(),
  measuringRule: vi.fn(),
  parseManifest: vi.fn(() => []),
  proofEnvironments: vi.fn(
    (_fs: unknown, _root: string, target: { environment: string }) =>
      Promise.resolve(target.environment),
  ),
  readManifestText: vi.fn(),
  readOverlay: vi.fn(),
  withFlagOn: vi.fn(),
}));

const FLAG = "ingress-agentgateway";
const OVERLAY = "infra/environments/local/environment.yaml";
const MEASURED = `Flag ${FLAG} is on in local for measurement, with no verification outcome yet; proof: measurement\n`;
const REFUSED_RUN =
  "docs/ideas/0001-proof.md: shared run run-7 failed, because other-flag is refuted in docs/ideas/0002-proof.md; run each flag again under a new run name";
const NO_PROOF = { proof: undefined, refused: [] };
const FAILED = 1;
const noOutcome = vi.mocked(noOutcomeMessage);

function overlay(environment: string, on: boolean, production = false) {
  return {
    environment,
    path: `infra/environments/${environment}/environment.yaml`,
    text: "",
    features: { [FLAG]: on },
    production,
  };
}

const flagContext = (overrides: { json?: boolean } = {}) =>
  fakeContext({
    options: { environment: "local" },
    operand: FLAG,
    ...overrides,
  });

beforeEach(() => {
  vi.mocked(readManifestText).mockResolvedValue('{"flags":[]}');
  vi.mocked(parseManifest).mockReturnValue([]);
  vi.mocked(flagRequires).mockResolvedValue([]);
  vi.mocked(readOverlay).mockResolvedValue(overlay("local", false));
  vi.mocked(activationProofWithRunGate).mockResolvedValue(NO_PROOF);
  vi.mocked(clearanceProof).mockResolvedValue(undefined);
  vi.mocked(measurementAccepted).mockResolvedValue(true);
  vi.mocked(measuringRule).mockResolvedValue((flag) => flag === FLAG);
  vi.mocked(withFlagOn).mockReturnValue("TURNED ON");
  vi.mocked(provenanceOn).mockResolvedValue(false);
  vi.mocked(recordedLabels).mockResolvedValue(new Set());
  vi.mocked(openLedger).mockResolvedValue({ ledger: fakeLedger().ledger });
});

describe("flag activate measures a harness flag in local, with the measurement flag on", () => {
  it("turns the flag on in local, records one activation with no idea and the measurement proof, and exits 0", async () => {
    const ledger = fakeLedger();
    vi.mocked(openLedger).mockResolvedValue({ ledger: ledger.ledger });
    const { context, writeFile, out } = flagContext();
    expect(await activate.run(context)).toBe(0);
    expect(measuringRule).toHaveBeenCalledWith(expect.anything(), "/repo");
    expect(
      writeFile.mock.calls.filter(([path]) => path === "/repo/" + OVERLAY),
    ).toEqual([["/repo/" + OVERLAY, "TURNED ON"]]);
    expect(ledger.write.mock.calls).toEqual([
      [
        {
          source: "claude",
          kind: "flag.activated",
          occurredAt: NOW,
          label: `${FLAG}@local`,
          proof: "measurement",
        },
      ],
    ]);
    expect(out()).toBe(MEASURED);
  });

  it("prints the measurement as one JSON line with source measurement, and no idea or proof path", async () => {
    const { context, out } = flagContext({ json: true });
    expect(await activate.run(context)).toBe(0);
    expect(out()).toBe(
      `${JSON.stringify({ flag: FLAG, environment: "local", source: "measurement" })}\n`,
    );
  });

  it("changes nothing and records nothing new when the same command runs again", async () => {
    vi.mocked(readOverlay).mockResolvedValue(overlay("local", true));
    vi.mocked(recordedLabels).mockResolvedValue(new Set([`${FLAG}@local`]));
    const ledger = fakeLedger();
    vi.mocked(openLedger).mockResolvedValue({ ledger: ledger.ledger });
    const { context, writeFile, out } = flagContext();
    expect(await activate.run(context)).toBe(0);
    expect(
      writeFile.mock.calls.filter(([path]) => path === "/repo/" + OVERLAY),
    ).toEqual([]);
    expect(ledger.write).not.toHaveBeenCalled();
    expect(out()).toBe(MEASURED);
  });

  it("keeps the refusal of a refused live run for a harness flag in local, and turns nothing on", async () => {
    vi.mocked(activationProofWithRunGate).mockResolvedValue({
      proof: undefined,
      refused: [REFUSED_RUN],
    });
    const ledger = fakeLedger();
    vi.mocked(openLedger).mockResolvedValue({ ledger: ledger.ledger });
    const { context, err, writeFile } = flagContext();
    expect(await activate.run(context)).toBe(FAILED);
    expect(err()).toContain(`No live run of ${FLAG} in local`);
    expect(err()).not.toContain("measurement");
    expect(writeFile).not.toHaveBeenCalled();
    expect(ledger.write).not.toHaveBeenCalled();
  });
});

describe("flag activate refuses what the measurement rule does not measure", () => {
  it("refuses a feature flag in local with no outcome, as before measuring existed", async () => {
    const measures = vi.fn(() => false);
    vi.mocked(measuringRule).mockResolvedValue(measures);
    noOutcome.mockReturnValue("NO OUTCOME MESSAGE");
    const { context, err, writeFile } = flagContext();
    expect(await activate.run(context)).toBe(FAILED);
    expect(measures).toHaveBeenCalledWith(FLAG, overlay("local", false));
    expect(err()).toBe("NO OUTCOME MESSAGE\n");
    expect(writeFile).not.toHaveBeenCalled();
  });

  it.each([
    ["nonprod", overlay("nonprod", false)],
    ["prod", overlay("prod", false, true)],
  ])(
    "refuses a harness flag in %s with no outcome, because measuring applies only in local",
    async (environment, target) => {
      vi.mocked(readOverlay).mockResolvedValue(target);
      vi.mocked(measuringRule).mockResolvedValue(() => false);
      noOutcome.mockReturnValue("NO OUTCOME MESSAGE");
      const { context, err, writeFile } = fakeContext({
        options: { environment },
        operand: FLAG,
      });
      expect(await activate.run(context)).toBe(FAILED);
      expect(err()).toBe("NO OUTCOME MESSAGE\n");
      expect(writeFile).not.toHaveBeenCalled();
    },
  );
});

describe("flag activate with the measurement flag off", () => {
  it("refuses a harness flag in local with no outcome, as before the wiring, and leaves the overlay alone", async () => {
    vi.mocked(measurementAccepted).mockResolvedValue(false);
    noOutcome.mockReturnValue("NO OUTCOME MESSAGE");
    const ledger = fakeLedger();
    vi.mocked(openLedger).mockResolvedValue({ ledger: ledger.ledger });
    const { context, err, writeFile } = flagContext();
    expect(await activate.run(context)).toBe(FAILED);
    expect(measuringRule).not.toHaveBeenCalled();
    expect(err()).toBe("NO OUTCOME MESSAGE\n");
    expect(writeFile).not.toHaveBeenCalled();
    expect(ledger.write).not.toHaveBeenCalled();
  });
});
