import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  activationProof,
  activationProofWithRunGate,
  clearanceProof,
  flagRequires,
  readOverlay,
  runGateOn,
  withFlagOn,
} from "../flag/index.js";
import { openLedger } from "./ledger-commands.js";
import { provenanceOn } from "./outcome-provenance.js";
import { activate } from "./flag-activate-command.js";
import { fakeContext, fakeLedger } from "./command-support.js";

vi.mock("../idea/index.js", () => ({ IdeaRepository: vi.fn() }));
vi.mock("./ledger-commands.js");
vi.mock("./flag-activate-messages.js");
vi.mock("./outcome-provenance.js");
vi.mock("../flag/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flag/index.js")>()),
  activationProof: vi.fn(),
  activationProofWithRunGate: vi.fn(),
  clearanceProof: vi.fn(),
  flagRequires: vi.fn(),
  proofEnvironments: vi.fn(
    (_fs: unknown, _root: string, target: { environment: string }) =>
      Promise.resolve(target.environment),
  ),
  readOverlay: vi.fn(),
  runGateOn: vi.fn(),
  withFlagOn: vi.fn(),
}));

const FLAG = "ingress-agentgateway";
const OVERLAY = "infra/environments/local/environment.yaml";
const PROOF = {
  idea: "0003",
  path: "docs/ideas/0003-proof.md",
  source: "live-run" as const,
};
const REASON =
  "docs/ideas/0001-proof.md: shared run run-7 failed, because other-flag is refuted in docs/ideas/0002-proof.md; run each flag again under a new run name";

beforeEach(() => {
  vi.mocked(flagRequires).mockResolvedValue([]);
  vi.mocked(readOverlay).mockResolvedValue({
    environment: "local",
    path: OVERLAY,
    text: "",
    features: { [FLAG]: false },
    production: false,
  });
  vi.mocked(runGateOn).mockResolvedValue(true);
  vi.mocked(activationProof).mockResolvedValue({ proof: PROOF, refused: [] });
  vi.mocked(activationProofWithRunGate).mockResolvedValue({
    proof: PROOF,
    refused: [],
  });
  vi.mocked(clearanceProof).mockResolvedValue(undefined);
  vi.mocked(withFlagOn).mockReturnValue("TURNED ON");
  vi.mocked(provenanceOn).mockResolvedValue(false);
  vi.mocked(openLedger).mockResolvedValue({ ledger: fakeLedger().ledger });
});

const flagContext = () =>
  fakeContext({ options: { environment: "local" }, operand: FLAG });

describe("flag activate asks the activation scan for the run gate", () => {
  it("scans with the run gate while the proof-run-gate flag is on", async () => {
    vi.mocked(runGateOn).mockResolvedValue(true);
    expect(await activate.run(flagContext().context)).toBe(0);
    expect(activationProofWithRunGate).toHaveBeenCalledWith(
      expect.anything(),
      FLAG,
      "local",
      undefined,
      false,
    );
    expect(activationProof).not.toHaveBeenCalled();
  });

  it("scans without the run gate while the proof-run-gate flag is off", async () => {
    vi.mocked(runGateOn).mockResolvedValue(false);
    expect(await activate.run(flagContext().context)).toBe(0);
    expect(activationProof).toHaveBeenCalledWith(
      expect.anything(),
      FLAG,
      "local",
      undefined,
      false,
    );
    expect(activationProofWithRunGate).not.toHaveBeenCalled();
  });
});

describe("flag activate refuses a confirmed record of a failed shared run before any write", () => {
  beforeEach(() => {
    vi.mocked(activationProofWithRunGate).mockResolvedValue({
      proof: undefined,
      refused: [REASON],
    });
  });

  it("names the failed flag, its record and the next step, leaving the overlay and the ledger unchanged", async () => {
    const { context, err, writeFile } = flagContext();
    expect(await activate.run(context)).toBe(1);
    expect(err()).toBe(
      `No live run of ${FLAG} in local counts, so ${OVERLAY} is unchanged: ${REASON}.\n`,
    );
    expect(writeFile).not.toHaveBeenCalled();
    expect(openLedger).not.toHaveBeenCalled();
  });

  it("does not advise a chart lock re-proof for a failed shared run", async () => {
    const { context, err } = flagContext();
    expect(await activate.run(context)).toBe(1);
    expect(err()).not.toContain("charts equal the release chart lock");
  });
});
