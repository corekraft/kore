import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  activationProofWithRunGate,
  exitAfterCleanupTicket,
  flagRequires,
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
import type { CommandContext } from "../runtime/index.js";
import { fakeContext, fakeLedger, NOW } from "./command-support.js";

vi.mock("../idea/index.js", () => ({ IdeaRepository: vi.fn() }));
vi.mock("./ledger-commands.js", () => ({ openLedger: vi.fn() }));
vi.mock("./flag-activation-records.js", () => ({ recordedLabels: vi.fn() }));
vi.mock("./flag-activate-messages.js", () => ({ noOutcomeMessage: vi.fn() }));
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
const FAILED = 1;
const OVERLAY = "infra/environments/local/environment.yaml";
const NO_PROOF = { proof: undefined, refused: [] };
const noOutcome = vi.mocked(noOutcomeMessage);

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

describe("flag activate refusals before any write", () => {
  it("refuses a command with no flag name, naming the usage", async () => {
    const { context, writeFile, err } = flagContext({ operand: undefined });
    expect(await activate.run(context)).toBe(FAILED);
    expect(err()).toBe(
      "Missing flag name; run `harness flag activate <flag> --environment <env>`.\n",
    );
    expect(writeFile).not.toHaveBeenCalled();
  });

  it.each([
    ["no environment", {}],
    ["a blank environment", { environment: "  " }],
  ])("refuses %s, naming the usage", async (_, options) => {
    const { context, err } = flagContext({ options });
    expect(await activate.run(context)).toBe(FAILED);
    expect(err()).toMatch(/^Missing --environment; run `harness flag activate/);
  });

  it("prints the error as a JSON line before the text with --json", async () => {
    const { context, err } = flagContext({ json: true, operand: undefined });
    expect(await activate.run(context)).toBe(FAILED);
    const message =
      "Missing flag name; run `harness flag activate <flag> --environment <env>`.";
    expect(err()).toBe(`${JSON.stringify({ error: message })}\n${message}\n`);
  });

  it("refuses a flag the overlay does not declare, listing the declared ones", async () => {
    vi.mocked(readOverlay).mockResolvedValue({
      ...overlay(false),
      features: { other: false },
    });
    const { context, err, writeFile } = flagContext();
    expect(await activate.run(context)).toBe(FAILED);
    expect(err()).toContain(
      `${OVERLAY} does not declare flag "${FLAG}". Declared: other. Declare it as false first.`,
    );
    expect(writeFile).not.toHaveBeenCalled();
  });
});

describe("flag activate on a retired flag", () => {
  it("refuses a retired flag, saying it is retired, and leaves the overlay alone", async () => {
    vi.mocked(parseManifest).mockReturnValue([
      {
        name: FLAG,
        kind: "harness",
        applies: ["local"],
        requires: [],
        pending: false,
        notApplicable: [],
        retired: true,
      },
    ]);
    const { context, err, writeFile } = flagContext();
    expect(await activate.run(context)).toBe(FAILED);
    expect(err()).toContain(
      `${FLAG} is retired, so flag activate changes nothing`,
    );
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("says none is declared when the overlay has no flags", async () => {
    vi.mocked(readOverlay).mockResolvedValue({
      ...overlay(false),
      features: {},
    });
    const { context, err } = flagContext();
    expect(await activate.run(context)).toBe(FAILED);
    expect(err()).toContain("Declared: none.");
  });

  it("refuses a flag with no verification outcome: passes the overlay to the wording module and throws what it returns, leaving the overlay unchanged", async () => {
    vi.mocked(activationProofWithRunGate).mockResolvedValue(NO_PROOF);
    noOutcome.mockReturnValue("NO OUTCOME MESSAGE");
    const { context, err, writeFile } = flagContext();
    expect(await activate.run(context)).toBe(FAILED);
    expect(noOutcome).toHaveBeenCalledWith(
      FLAG,
      "local",
      overlay(false),
      false,
      false,
    );
    expect(err()).toBe("NO OUTCOME MESSAGE\n");
    expect(writeFile).not.toHaveBeenCalled();
  });
});

describe("flag activate help names --path for a live run while proof-provenance is on", () => {
  it("says the record a live run needs --path while the local overlay turns proof-provenance on", () => {
    expect(activate.help.whenNot).toContain(
      "use outcome record (a flag live run needs --path <flagged path> while the local overlay turns proof-provenance on), then return here",
    );
  });
});

describe("flag activate refusal while proof-provenance is on", () => {
  it("tells the wording module that proof-provenance is on, so the live-run command names --path", async () => {
    vi.mocked(activationProofWithRunGate).mockResolvedValue(NO_PROOF);
    vi.mocked(provenanceOn).mockResolvedValue(true);
    noOutcome.mockReturnValue("NO OUTCOME MESSAGE");
    const { context, err, writeFile } = flagContext();
    expect(await activate.run(context)).toBe(FAILED);
    expect(provenanceOn).toHaveBeenCalledWith(expect.anything(), "/repo");
    expect(noOutcome).toHaveBeenCalledWith(
      FLAG,
      "local",
      overlay(false),
      false,
      true,
    );
    expect(err()).toBe("NO OUTCOME MESSAGE\n");
    expect(writeFile).not.toHaveBeenCalled();
  });
});

describe("flag activate failures that leave the overlay alone", () => {
  it("fails with the flag still off when the ledger cannot be opened", async () => {
    vi.mocked(openLedger).mockResolvedValue({ error: "no ledger here" });
    const { context, err, writeFile } = flagContext();
    expect(await activate.run(context)).toBe(FAILED);
    expect(err()).toBe("no ledger here\n");
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("names the failure of finding the repository root, whatever its type", async () => {
    const { context, deps, err } = flagContext();
    deps.root = () => Promise.reject("no checkout");
    expect(await activate.run(context)).toBe(FAILED);
    expect(err()).toBe("no checkout\n");
  });

  it("rethrows an error that is not a flag error, so a bug is never reported as a refusal", async () => {
    vi.mocked(readOverlay).mockRejectedValue(new Error("disk on fire"));
    const { context } = flagContext();
    await expect(activate.run(context)).rejects.toThrow("disk on fire");
  });
});

describe("flag activate writes", () => {
  it("writes the overlay with the flag on, records the event, and prints the proof", async () => {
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
          idea: "0001",
          label: `${FLAG}@local`,
        },
      ],
    ]);
    expect(out()).toBe(`Flag ${FLAG} is on in local; proof: ${PROOF.path}\n`);
  });

  it("prints the activation as one JSON line with --json", async () => {
    const { context, out } = flagContext({ json: true });
    vi.mocked(openLedger).mockResolvedValue({ ledger: fakeLedger().ledger });
    expect(await activate.run(context)).toBe(0);
    expect(JSON.parse(out())).toEqual({
      flag: FLAG,
      environment: "local",
      idea: "0001",
      proof: PROOF.path,
      source: "live-run",
    });
  });

  it("runs the cleanup ticket step for the flag after the overlay is written, and exits 0 from it", async () => {
    vi.mocked(openLedger).mockResolvedValue({ ledger: fakeLedger().ledger });
    const { context } = flagContext();
    expect(await activate.run(context)).toBe(0);
    expect(exitAfterCleanupTicket).toHaveBeenCalledTimes(1);
    const call = vi.mocked(exitAfterCleanupTicket).mock.calls[0];
    expect([call?.[1], call?.[2], call?.[3]?.environment]).toEqual([
      "/repo",
      FLAG,
      "local",
    ]);
  });
});

describe("flag activate under an owner waiver", () => {
  it("says a flag turned on under an owner waiver rests on the waiver, not a live run", async () => {
    vi.mocked(activationProofWithRunGate).mockResolvedValue({
      proof: { ...PROOF, source: "owner-waiver" },
      refused: [],
    });
    vi.mocked(openLedger).mockResolvedValue({ ledger: fakeLedger().ledger });
    const { context, out } = flagContext();
    expect(await activate.run(context)).toBe(0);
    expect(out()).toBe(
      `Flag ${FLAG} is on in local under an owner waiver, not a live run; proof: ${PROOF.path}\n`,
    );
  });

  it("refuses a rejected ledger event after the overlay is written, naming the rerun", async () => {
    const rejected = fakeLedger([], {
      ok: false,
      field: "label",
      message: "bad label.",
    });
    vi.mocked(openLedger).mockResolvedValue({ ledger: rejected.ledger });
    const { context, err } = flagContext();
    expect(await activate.run(context)).toBe(FAILED);
    expect(err()).toBe(
      `${FLAG} is on in local, but its ledger event was rejected: bad label. Fix the ledger, then rerun \`harness flag activate ${FLAG} --environment local\` to record it.\n`,
    );
  });

  it("does not rewrite a flag already on with its event recorded", async () => {
    vi.mocked(readOverlay).mockResolvedValue(overlay(true));
    vi.mocked(recordedLabels).mockResolvedValue(new Set([`${FLAG}@local`]));
    const recorded = fakeLedger();
    vi.mocked(openLedger).mockResolvedValue({ ledger: recorded.ledger });
    const { context, writeFile } = flagContext();
    expect(await activate.run(context)).toBe(0);
    expect(writeFile).not.toHaveBeenCalled();
    expect(recorded.write).not.toHaveBeenCalled();
  });
  it("repairs a missing event on a flag already on, without rewriting the overlay", async () => {
    vi.mocked(readOverlay).mockResolvedValue(overlay(true));
    const unrecorded = fakeLedger();
    vi.mocked(openLedger).mockResolvedValue({ ledger: unrecorded.ledger });
    const { context, writeFile } = flagContext();
    expect(await activate.run(context)).toBe(0);
    expect(writeFile).not.toHaveBeenCalled();
    expect(unrecorded.write).toHaveBeenCalledTimes(1);
  });
});

describe("flag activate help on the owner's stop", () => {
  it("says loop-owner-stop is read from the main checkout, and that a missing one refuses a loop session", () => {
    expect(activate.help.purpose).toContain(
      "With loop-owner-stop on in the main checkout's local overlay",
    );
    expect(activate.help.exits[1]?.meaning).toContain(
      "for a loop session, the main checkout cannot be found from the harness bundle's location (with loop-owner-stop on or off)",
    );
  });
});
