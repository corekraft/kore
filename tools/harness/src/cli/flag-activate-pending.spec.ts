import { beforeEach, describe, expect, it, vi } from "vitest";
import { readOverlay } from "../flag/index.js";
import { openLedger } from "./ledger-commands.js";
import {
  activationFor,
  assertCanTurnOn,
  guarded,
  releaseLock,
  root,
  text,
} from "./flag-command-helpers.js";
import { activate } from "./flag-activate-command.js";
import { fakeContext, fakeLedger, NOW } from "./command-support.js";

vi.mock("../idea/index.js", () => ({ IdeaRepository: vi.fn() }));
vi.mock("./ledger-commands.js", () => ({ openLedger: vi.fn() }));
vi.mock("./outcome-provenance.js", () => ({ provenanceOn: vi.fn() }));
vi.mock("./flag-command-helpers.js", () => ({
  activationFor: vi.fn(),
  assertCanTurnOn: vi.fn(),
  guarded: vi.fn(),
  releaseLock: vi.fn(),
  root: vi.fn(),
  text: vi.fn(),
}));
vi.mock("../flag/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flag/index.js")>()),
  parseManifest: vi.fn(() => []),
  readManifestText: vi.fn(() => Promise.resolve('{"flags":[]}')),
  readOverlay: vi.fn(),
}));

const FLAG = "ingress-agentgateway";
const LABEL = `${FLAG}@local`;
const EARLIER = "2026-01-01T00:00:00.000Z";
const PROOF = {
  idea: "0001",
  path: "docs/ideas/0001-proof.md",
  source: "live-run" as const,
};

function overlayOn() {
  return {
    environment: "local",
    path: "infra/environments/local/environment.yaml",
    text: "",
    features: { [FLAG]: true },
    production: false,
  };
}

function flagContext() {
  return fakeContext({ options: { environment: "local" }, operand: FLAG });
}

beforeEach(() => {
  vi.mocked(root).mockResolvedValue("/repo");
  vi.mocked(text).mockImplementation((options, key) => {
    const value = options[key];
    return typeof value === "string" ? value : undefined;
  });
  vi.mocked(guarded).mockImplementation((_context, action) => action());
  vi.mocked(releaseLock).mockResolvedValue(undefined);
  vi.mocked(assertCanTurnOn).mockResolvedValue(undefined);
  vi.mocked(readOverlay).mockResolvedValue(overlayOn());
  vi.mocked(activationFor).mockResolvedValue({
    proof: PROOF,
    refused: [],
  });
});

describe("flag activate records the activation of a flag its merge turned on", () => {
  it("records the activation when only the merge's pending record exists", async () => {
    const ledger = fakeLedger([
      { kind: "flag.activation-pending", label: LABEL, occurredAt: EARLIER },
    ]);
    vi.mocked(openLedger).mockResolvedValue({ ledger: ledger.ledger });
    const { context, writeFile } = flagContext();
    expect(await activate.run(context)).toBe(0);
    expect(writeFile).not.toHaveBeenCalled();
    expect(ledger.write.mock.calls).toEqual([
      [
        {
          source: "claude",
          kind: "flag.activated",
          occurredAt: NOW,
          idea: PROOF.idea,
          label: LABEL,
        },
      ],
    ]);
  });

  it("records nothing more when the activation came after the pending record", async () => {
    const ledger = fakeLedger([
      { kind: "flag.activation-pending", label: LABEL, occurredAt: EARLIER },
      { kind: "flag.activated", label: LABEL, occurredAt: NOW },
    ]);
    vi.mocked(openLedger).mockResolvedValue({ ledger: ledger.ledger });
    const { context } = flagContext();
    expect(await activate.run(context)).toBe(0);
    expect(ledger.write).not.toHaveBeenCalled();
  });
});
