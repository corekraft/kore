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
import { provenanceOn } from "./outcome-provenance.js";
import { activate } from "./flag-activate-command.js";
import { recordedLabels } from "./flag-activation-records.js";
import type { CommandContext } from "../runtime/index.js";
import { fakeContext, fakeLedger } from "./command-support.js";

vi.mock("../idea/index.js", () => ({ IdeaRepository: vi.fn() }));
vi.mock("./ledger-commands.js", () => ({ openLedger: vi.fn() }));
vi.mock("./flag-activation-records.js", () => ({ recordedLabels: vi.fn() }));
vi.mock("./outcome-provenance.js", () => ({ provenanceOn: vi.fn() }));
vi.mock("../flag/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flag/index.js")>()),
  activationProofWithRunGate: vi.fn(),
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

const FLAG = "ingress-agentgateway";
const PROOF = {
  idea: "0001",
  path: "docs/ideas/0001-proof.md",
  source: "live-run" as const,
};
const OVERLAY = "infra/environments/local/environment.yaml";

const flagContext = (overrides: Partial<CommandContext> = {}) =>
  fakeContext({
    options: { environment: "local" },
    operand: FLAG,
    ...overrides,
  });

function overlay(on: boolean) {
  return {
    environment: "local",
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
  vi.mocked(readOverlay).mockResolvedValue(overlay(false));
  vi.mocked(activationProofWithRunGate).mockResolvedValue({
    proof: PROOF,
    refused: [],
  });
  vi.mocked(withFlagOn).mockReturnValue("TURNED ON");
  vi.mocked(provenanceOn).mockResolvedValue(false);
  vi.mocked(openLedger).mockResolvedValue({ ledger: fakeLedger().ledger });
  vi.mocked(recordedLabels).mockResolvedValue(new Set());
});

describe("flag activate on a flag already on in local", () => {
  it("does not rewrite a flag already on with its event recorded", async () => {
    vi.mocked(readOverlay).mockResolvedValue(overlay(true));
    vi.mocked(recordedLabels).mockResolvedValue(new Set([`${FLAG}@local`]));
    const recorded = fakeLedger();
    vi.mocked(openLedger).mockResolvedValue({ ledger: recorded.ledger });
    const { context, writeFile } = flagContext();
    expect(await activate.run(context)).toBe(0);
    expect(writeFile).not.toHaveBeenCalledWith(
      expect.stringMatching(/environment\.yaml$/),
      expect.anything(),
    );
    expect(recorded.write).not.toHaveBeenCalled();
  });

  it("repairs a missing event on a flag already on, without rewriting the overlay", async () => {
    vi.mocked(readOverlay).mockResolvedValue(overlay(true));
    const unrecorded = fakeLedger();
    vi.mocked(openLedger).mockResolvedValue({ ledger: unrecorded.ledger });
    const { context, writeFile } = flagContext();
    expect(await activate.run(context)).toBe(0);
    expect(writeFile).not.toHaveBeenCalledWith(
      expect.stringMatching(/environment\.yaml$/),
      expect.anything(),
    );
    expect(unrecorded.write).toHaveBeenCalledTimes(1);
  });
});
