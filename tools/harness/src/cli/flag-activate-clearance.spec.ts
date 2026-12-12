import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  activationProofWithRunGate,
  readManifestText,
  clearanceAccepted,
  clearanceProof,
  flagRequires,
  readOverlay,
  withFlagOn,
} from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";
import { openLedger } from "./ledger-commands.js";
import { noOutcomeMessage } from "./flag-activate-messages.js";
import { provenanceOn } from "./outcome-provenance.js";
import { activate } from "./flag-activate-command.js";
import { fakeContext, fakeLedger, NOW } from "./command-support.js";

vi.mock("../idea/index.js", () => ({ IdeaRepository: vi.fn() }));
vi.mock("./ledger-commands.js");
vi.mock("./flag-activate-messages.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./flag-activate-messages.js")>()),
  noOutcomeMessage: vi.fn(),
}));
vi.mock("./outcome-provenance.js");
vi.mock("../flag/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flag/index.js")>()),
  activationProofWithRunGate: vi.fn(),
  clearanceAccepted: vi.fn(),
  clearanceProof: vi.fn(),
  flagRequires: vi.fn(),
  proofEnvironments: vi.fn(
    (_fs: unknown, _root: string, target: { environment: string }) =>
      Promise.resolve(target.environment),
  ),
  readManifestText: vi.fn(),
  parseManifest: vi.fn(() => []),
  readOverlay: vi.fn(),
  withFlagOn: vi.fn(),
}));

const FLAG = "ingress-agentgateway";
const CLEARED_IN = "managed-example";
const CLEARANCE = {
  idea: "0003",
  path: "docs/ideas/0003-proof.md",
  source: "release-gate-clearance" as const,
};

const flagContext = (environment: string) => {
  const fake = fakeContext({ options: { environment }, operand: FLAG });
  fake.deps.fs.readdir = vi.fn<FileSystem["readdir"]>(() =>
    Promise.resolve([]),
  );
  return fake;
};

beforeEach(() => {
  vi.mocked(readManifestText).mockResolvedValue('{"flags":[]}');
  vi.mocked(flagRequires).mockResolvedValue([]);
  vi.mocked(provenanceOn).mockResolvedValue(false);
  vi.mocked(readOverlay).mockResolvedValue({
    environment: CLEARED_IN,
    path: `infra/environments/${CLEARED_IN}/environment.yaml`,
    text: "",
    features: { [FLAG]: false },
    production: false,
  });
  vi.mocked(activationProofWithRunGate).mockResolvedValue({
    proof: undefined,
    refused: [],
  });
  vi.mocked(clearanceAccepted).mockResolvedValue(true);
  vi.mocked(clearanceProof).mockImplementation(
    async (_repo, _flag, _environment, accepted) =>
      (await accepted()) ? CLEARANCE : undefined,
  );
  vi.mocked(withFlagOn).mockReturnValue("TURNED ON");
  vi.mocked(openLedger).mockResolvedValue({ ledger: fakeLedger().ledger });
  vi.mocked(noOutcomeMessage).mockReturnValue("NO OUTCOME MESSAGE");
});

describe("flag activate accepts a clearance in a non-local environment", () => {
  it("accepts a clearance in a production-marked environment, as ADR 0188 says it covers production too", async () => {
    vi.mocked(readOverlay).mockResolvedValue({
      environment: CLEARED_IN,
      path: `infra/environments/${CLEARED_IN}/environment.yaml`,
      text: "",
      features: { [FLAG]: false },
      production: true,
    });
    const { context } = flagContext(CLEARED_IN);
    expect(await activate.run(context)).toBe(0);
  });

  it("turns the flag on, records the activation, and names the clearance of local proof", async () => {
    const { context, writeFile, out } = flagContext(CLEARED_IN);
    const ledger = fakeLedger();
    vi.mocked(openLedger).mockResolvedValue({ ledger: ledger.ledger });
    expect(await activate.run(context)).toBe(0);
    expect(writeFile.mock.calls).toEqual([
      [`/repo/infra/environments/${CLEARED_IN}/environment.yaml`, "TURNED ON"],
    ]);
    expect(ledger.write.mock.calls).toEqual([
      [
        {
          source: "claude",
          kind: "flag.activated",
          occurredAt: NOW,
          idea: "0003",
          label: `${FLAG}@${CLEARED_IN}`,
        },
      ],
    ]);
    expect(out()).toBe(
      `Flag ${FLAG} is on in ${CLEARED_IN} under a release-gate clearance of local proof, not a live run; proof: ${CLEARANCE.path}\n`,
    );
  });
});

describe("flag activate still refuses without an accepted clearance", () => {
  it("refuses a non-local flag with no clearance on record, leaving the overlay unchanged", async () => {
    vi.mocked(clearanceProof).mockResolvedValue(undefined);
    const { context, err, writeFile } = flagContext(CLEARED_IN);
    expect(await activate.run(context)).toBe(1);
    expect(err()).toBe("NO OUTCOME MESSAGE\n");
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("refuses a recorded clearance when no local overlay accepts one", async () => {
    vi.mocked(clearanceAccepted).mockResolvedValue(false);
    const { context, err, writeFile } = flagContext(CLEARED_IN);
    expect(await activate.run(context)).toBe(1);
    expect(err()).toBe("NO OUTCOME MESSAGE\n");
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("asks the clearance lookup for local, which never accepts one, so local still needs its own live run", async () => {
    vi.mocked(clearanceProof).mockResolvedValue(undefined);
    const { context, err, writeFile } = flagContext("local");
    expect(await activate.run(context)).toBe(1);
    expect(clearanceProof).toHaveBeenCalledWith(
      expect.anything(),
      FLAG,
      "local",
      expect.any(Function),
    );
    expect(err()).toBe("NO OUTCOME MESSAGE\n");
    expect(writeFile).not.toHaveBeenCalled();
  });
});

describe("flag activate names the clearance in a refusal when a local overlay accepts one", () => {
  it("passes true to the refusal message for a non-local environment", async () => {
    vi.mocked(clearanceProof).mockResolvedValue(undefined);
    expect(await activate.run(flagContext(CLEARED_IN).context)).toBe(1);
    expect(noOutcomeMessage).toHaveBeenLastCalledWith(
      FLAG,
      CLEARED_IN,
      expect.anything(),
      true,
      false,
    );
  });

  it("passes false when no local overlay accepts one, and never asks for local", async () => {
    vi.mocked(clearanceProof).mockResolvedValue(undefined);
    vi.mocked(clearanceAccepted).mockResolvedValue(false);
    expect(await activate.run(flagContext(CLEARED_IN).context)).toBe(1);
    expect(noOutcomeMessage).toHaveBeenLastCalledWith(
      FLAG,
      CLEARED_IN,
      expect.anything(),
      false,
      false,
    );
    vi.mocked(clearanceAccepted).mockClear();
    expect(await activate.run(flagContext("local").context)).toBe(1);
    expect(clearanceAccepted).not.toHaveBeenCalled();
    expect(noOutcomeMessage).toHaveBeenLastCalledWith(
      FLAG,
      "local",
      expect.anything(),
      false,
      false,
    );
  });

  it("adds the clearance to a chart-lock refusal when a local overlay accepts one", async () => {
    vi.mocked(clearanceProof).mockResolvedValue(undefined);
    vi.mocked(activationProofWithRunGate).mockResolvedValue({
      proof: undefined,
      refused: ["docs/ideas/0002-proof.md: its main-lock charts differ"],
    });
    const { context, err } = flagContext(CLEARED_IN);
    expect(await activate.run(context)).toBe(1);
    expect(err()).toContain(
      "A release-gate clearance of local proof counts too (ADR 0188).",
    );
  });
});
