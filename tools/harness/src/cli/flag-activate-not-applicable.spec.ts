import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  exitAfterCleanupTicket,
  flagRequires,
  parseManifest,
  pickActivationProof,
  readManifestText,
  readOverlay,
  withFlagOn,
} from "../flag/index.js";
import { activate } from "./flag-activate-command.js";
import { recordedLabels } from "./flag-activation-records.js";
import { openLedger } from "./ledger-commands.js";
import { fakeContext, fakeLedger } from "./command-support.js";

vi.mock("../idea/index.js", () => ({ IdeaRepository: vi.fn() }));
vi.mock("./ledger-commands.js", () => ({ openLedger: vi.fn() }));
vi.mock("./flag-activation-records.js", () => ({ recordedLabels: vi.fn() }));
vi.mock("./flag-activate-messages.js", () => ({
  activationReport: vi.fn(() => "ACTIVATED\n"),
  noOutcomeMessage: vi.fn(() => "NO OUTCOME"),
}));
vi.mock("./outcome-provenance.js", () => ({
  provenanceOn: vi.fn(() => Promise.resolve(false)),
}));
vi.mock("../flag/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flag/index.js")>()),
  pickActivationProof: vi.fn(),
  measurementAccepted: vi.fn(() => Promise.resolve(false)),
  exitAfterCleanupTicket: vi.fn(() => Promise.resolve(0)),
  flagRequires: vi.fn(),
  readManifestText: vi.fn(),
  parseManifest: vi.fn(),
  proofEnvironments: vi.fn(
    (_fs: unknown, _root: string, target: { environment: string }) =>
      Promise.resolve(target.environment),
  ),
  readOverlay: vi.fn(),
  withFlagOn: vi.fn(),
}));

const FLAG = "database-routes";
const SWITCH = "flag-activate-refuses-not-applicable";
const OVERLAY = "infra/environments/local/environment.yaml";
const FAILED = 1;
const PROOF = {
  idea: "0001",
  path: "docs/ideas/0001-proof.md",
  source: "live-run" as const,
};

function overlay(features: Record<string, boolean>) {
  return {
    environment: "local",
    path: OVERLAY,
    text: "",
    features,
    production: false,
  };
}

function manifestWith(notApplicable: string[], reason?: string) {
  return [
    {
      name: FLAG,
      kind: "feature",
      applies: ["local", "vps"],
      requires: [],
      pending: false,
      notApplicable,
      ...(reason === undefined ? {} : { reason }),
    },
  ];
}

const flagContext = () =>
  fakeContext({ options: { environment: "local" }, operand: FLAG });

beforeEach(() => {
  vi.mocked(readManifestText).mockResolvedValue('{"flags":[]}');
  vi.mocked(parseManifest).mockReturnValue([]);
  vi.mocked(flagRequires).mockResolvedValue([]);
  vi.mocked(readOverlay).mockResolvedValue(
    overlay({ [SWITCH]: true, [FLAG]: false }),
  );
  vi.mocked(pickActivationProof).mockResolvedValue({
    proof: PROOF,
    refused: [],
  });
  vi.mocked(withFlagOn).mockReturnValue("TURNED ON");
  vi.mocked(openLedger).mockResolvedValue({ ledger: fakeLedger().ledger });
  vi.mocked(recordedLabels).mockResolvedValue(new Set());
  vi.mocked(exitAfterCleanupTicket).mockResolvedValue(0);
});

describe("flag activate refuses a flag the manifest marks not applicable", () => {
  it("refuses, names the manifest entry, and changes no file", async () => {
    vi.mocked(parseManifest).mockReturnValue(
      manifestWith(
        ["local"],
        "local keeps the 5432 passthrough off.",
      ) as never,
    );
    const { context, err, writeFile } = flagContext();
    expect(await activate.run(context)).toBe(FAILED);
    expect(err()).toContain(
      `${FLAG} is not applicable to local: infra/catalog/flags.yaml marks ${FLAG} not applicable to local (local keeps the 5432 passthrough off.), so ${OVERLAY} is unchanged.`,
    );
    expect(writeFile).not.toHaveBeenCalled();
    expect(pickActivationProof).not.toHaveBeenCalled();
  });

  it("turns on a flag the manifest marks applicable to the environment", async () => {
    vi.mocked(parseManifest).mockReturnValue(
      manifestWith(["vps"], "vps only.") as never,
    );
    const { context, writeFile } = flagContext();
    expect(await activate.run(context)).toBe(0);
    expect(
      writeFile.mock.calls.filter(([path]) => path === "/repo/" + OVERLAY),
    ).toEqual([["/repo/" + OVERLAY, "TURNED ON"]]);
  });
});
