import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  activationProofWithRunGate,
  flagRequires,
  parseManifest,
  readManifestText,
  readOverlay,
  withFlagOn,
} from "../flag/index.js";
import { openLedger } from "./ledger-commands.js";
import { noOutcomeMessage } from "./flag-activate-messages.js";
import { measuringOn } from "./flag-activate-measures.js";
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
vi.mock("./flag-activate-measures.js", () => ({ measuringOn: vi.fn() }));
vi.mock("./outcome-provenance.js", () => ({ provenanceOn: vi.fn() }));
vi.mock("../flag/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flag/index.js")>()),
  activationProofWithRunGate: vi.fn(),
  clearanceAccepted: vi.fn(() => Promise.resolve(false)),
  clearanceProof: vi.fn(() => Promise.resolve(undefined)),
  exitAfterCleanupTicket: vi.fn(() => Promise.resolve(0)),
  flagRequires: vi.fn(),
  readManifestText: vi.fn(),
  parseManifest: vi.fn(() => []),
  proofEnvironments: vi.fn(
    (_fs: unknown, _root: string, target: { environment: string }) =>
      Promise.resolve(target.environment),
  ),
  readOverlay: vi.fn(),
  withFlagOn: vi.fn(),
}));

const FLAG = "review-delta";
const OVERLAY = "infra/environments/local/environment.yaml";
const NO_PROOF = { proof: undefined, refused: [] };
const FAILED = 1;
const noOutcome = vi.mocked(noOutcomeMessage);

const flagContext = (environment = "local") =>
  fakeContext({ options: { environment }, operand: FLAG });

function overlay(environment: string, on: boolean) {
  return {
    environment,
    path: OVERLAY,
    text: "",
    features: { [FLAG]: on },
    production: false,
  };
}

beforeEach(() => {
  vi.mocked(readManifestText).mockResolvedValue('{"flags":[]}');
  vi.mocked(parseManifest).mockReturnValue([]);
  vi.mocked(flagRequires).mockResolvedValue([]);
  vi.mocked(readOverlay).mockResolvedValue(overlay("local", false));
  vi.mocked(activationProofWithRunGate).mockResolvedValue(NO_PROOF);
  vi.mocked(withFlagOn).mockReturnValue("TURNED ON");
  vi.mocked(provenanceOn).mockResolvedValue(false);
  vi.mocked(openLedger).mockResolvedValue({ ledger: fakeLedger().ledger });
  vi.mocked(recordedLabels).mockResolvedValue(new Set());
  vi.mocked(measuringOn).mockResolvedValue(true);
  noOutcome.mockReturnValue("NO OUTCOME MESSAGE");
});

describe("flag activate measures a flag in local with no outcome", () => {
  it("turns the flag on, records the event with proof measurement, and names the proof", async () => {
    const { context, writeFile, out } = flagContext();
    const ledger = fakeLedger();
    vi.mocked(openLedger).mockResolvedValue({ ledger: ledger.ledger });
    expect(await activate.run(context)).toBe(0);
    expect(writeFile.mock.calls).toEqual([["/repo/" + OVERLAY, "TURNED ON"]]);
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
    expect(out()).toBe(
      `Flag ${FLAG} is on in local for measurement, with no verification outcome yet; proof: measurement\n`,
    );
    expect(noOutcome).not.toHaveBeenCalled();
  });

  it("prints the measurement as one JSON line with --json", async () => {
    const { context, out } = fakeContext({
      json: true,
      options: { environment: "local" },
      operand: FLAG,
    });
    expect(await activate.run(context)).toBe(0);
    expect(out()).toBe(
      `${JSON.stringify({ flag: FLAG, environment: "local", source: "measurement" })}\n`,
    );
  });

  it("refuses with the no-outcome wording and leaves the overlay alone when the rule does not measure", async () => {
    vi.mocked(measuringOn).mockResolvedValue(false);
    const { context, err, writeFile } = flagContext();
    expect(await activate.run(context)).toBe(FAILED);
    expect(err()).toBe("NO OUTCOME MESSAGE\n");
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("asks the rule about the overlay it would turn on, so another environment is refused", async () => {
    vi.mocked(readOverlay).mockResolvedValue(overlay("vps", false));
    vi.mocked(measuringOn).mockResolvedValue(false);
    const { context, writeFile } = flagContext("vps");
    expect(await activate.run(context)).toBe(FAILED);
    expect(measuringOn).toHaveBeenCalledWith(
      expect.anything(),
      "/repo",
      FLAG,
      expect.objectContaining({ environment: "vps" }),
    );
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("keeps the refusal when a recorded live run was refused, since that is not a missing outcome", async () => {
    vi.mocked(activationProofWithRunGate).mockResolvedValue({
      proof: undefined,
      refused: ["the shared run failed"],
    });
    const { context, writeFile } = flagContext();
    expect(await activate.run(context)).toBe(FAILED);
    expect(measuringOn).not.toHaveBeenCalled();
    expect(writeFile).not.toHaveBeenCalled();
  });
});

describe("flag activate keeps its other gates and says what local measures", () => {
  it("refuses in local when a required flag is off, before any measurement is asked", async () => {
    vi.mocked(flagRequires).mockResolvedValue(["ingress-agentgateway"]);
    vi.mocked(readOverlay).mockResolvedValue({
      ...overlay("local", false),
      features: { [FLAG]: false, "ingress-agentgateway": false },
    });
    const { context, err, writeFile } = flagContext();
    expect(await activate.run(context)).toBe(FAILED);
    expect(err()).toContain("ingress-agentgateway");
    expect(measuringOn).not.toHaveBeenCalled();
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("says in its help that local measures a harness flag, under the measurement proof", () => {
    expect(activate.help.purpose).toContain("flag-activate-measures-local");
    expect(activate.help.purpose).toContain("to measure it");
    expect(activate.help.purpose).toContain("named measurement");
    expect(activate.help.purpose).toContain("outcome gate");
  });
});
