import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  activationProofWithRunGate,
  exitAfterCleanupTicket,
  flagRequires,
  parseManifest,
  readManifestText,
  readOverlay,
  withActivationRecord,
  withFlagOn,
} from "../flag/index.js";
import { activate } from "./flag-activate-command.js";
import { openLedger } from "./ledger-commands.js";
import { provenanceOn } from "./outcome-provenance.js";
import { recordedLabels } from "./flag-activation-records.js";
import { fakeContext, fakeLedger, NOW } from "./command-support.js";
import type { CommandContext } from "../runtime/index.js";

vi.mock("./ledger-commands.js", () => ({ openLedger: vi.fn() }));
vi.mock("./flag-activation-records.js", () => ({ recordedLabels: vi.fn() }));
vi.mock("./outcome-provenance.js", () => ({ provenanceOn: vi.fn() }));
vi.mock("../flag/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flag/index.js")>()),
  activationProofWithRunGate: vi.fn(),
  measurementAccepted: vi.fn(() => Promise.resolve(false)),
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
const RECORDS = "/repo/infra/activations.yaml";

const flagContext = (): ReturnType<typeof fakeContext> =>
  fakeContext({
    options: { environment: "local" },
    operand: FLAG,
  } as Partial<CommandContext>);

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
  vi.mocked(exitAfterCleanupTicket).mockResolvedValue(0);
});

describe("flag activate records the activation in git", () => {
  it("names the flag, the environment, the time and the idea that holds the proof in the records file", async () => {
    const { context, writeFile } = flagContext();
    expect(await activate.run(context)).toBe(0);
    expect(writeFile).toHaveBeenCalledWith(
      RECORDS,
      withActivationRecord(null, {
        flag: FLAG,
        environment: "local",
        activatedAt: NOW,
        proof: "0001",
      }),
    );
  });

  it("writes no second record when the flag already has one, so a rerun leaves the records file as it was", async () => {
    vi.mocked(readOverlay).mockResolvedValue(overlay(true));
    const existing = withActivationRecord(null, {
      flag: FLAG,
      environment: "local",
      activatedAt: "2026-12-01T00:00:00.000Z",
      proof: "0001",
    });
    const { context, deps, writeFile } = flagContext();
    deps.fs.exists = vi.fn(() => Promise.resolve(true));
    deps.fs.readFile = vi.fn(() => Promise.resolve(existing ?? ""));
    expect(await activate.run(context)).toBe(0);
    expect(writeFile).not.toHaveBeenCalledWith(RECORDS, expect.anything());
  });
});
