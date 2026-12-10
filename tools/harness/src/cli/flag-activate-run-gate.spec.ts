import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearanceProof,
  FlagError,
  isRunRefusal,
  readOverlay,
  RUN_GATE_FLAG,
  withFlagOn,
} from "../flag/index.js";
import { openLedger } from "./ledger-commands.js";
import { provenanceOn } from "./outcome-provenance.js";
import {
  activationFor,
  assertCanTurnOn,
  guarded,
  releaseLock,
  root,
  text,
} from "./flag-command-helpers.js";
import { activate } from "./flag-activate-command.js";
import { fakeContext, fakeLedger } from "./command-support.js";

vi.mock("../idea/index.js", () => ({ IdeaRepository: vi.fn() }));
vi.mock("./ledger-commands.js");
vi.mock("./flag-activate-messages.js");
vi.mock("./outcome-provenance.js");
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
  readManifestText: vi.fn(() => Promise.resolve('{"flags":[]}')),
  parseManifest: vi.fn(() => []),
  clearanceProof: vi.fn(),
  isRunRefusal: vi.fn(),
  readOverlay: vi.fn(),
  withFlagOn: vi.fn(),
}));

const FLAG = "ingress-agentgateway";
const OVERLAY = "infra/environments/local/environment.yaml";
const REASON =
  "docs/ideas/0001-proof.md: shared run run-7 failed, because other-flag is refuted in docs/ideas/0002-proof.md; run each flag again under a new run name";

beforeEach(() => {
  vi.mocked(root).mockResolvedValue("/repo");
  vi.mocked(text).mockImplementation((options, key) => {
    const value = options[key];
    return typeof value === "string" ? value : undefined;
  });
  vi.mocked(releaseLock).mockResolvedValue(undefined);
  vi.mocked(assertCanTurnOn).mockResolvedValue(undefined);
  vi.mocked(guarded).mockImplementation(async ({ deps }, action) => {
    try {
      return await action();
    } catch (error) {
      if (!(error instanceof FlagError)) {
        throw error;
      }
      deps.stderr(`${error.message}\n`);
      return 1;
    }
  });
  vi.mocked(readOverlay).mockResolvedValue({
    environment: "local",
    path: OVERLAY,
    text: "",
    features: { [FLAG]: false, [RUN_GATE_FLAG]: false },
    production: false,
  });
  vi.mocked(activationFor).mockResolvedValue({
    proof: undefined,
    refused: [REASON],
  });
  vi.mocked(clearanceProof).mockResolvedValue(undefined);
  vi.mocked(isRunRefusal).mockReturnValue(true);
  vi.mocked(withFlagOn).mockReturnValue("TURNED ON");
  vi.mocked(provenanceOn).mockResolvedValue(false);
  vi.mocked(openLedger).mockResolvedValue({ ledger: fakeLedger().ledger });
});

const flagContext = () =>
  fakeContext({ options: { environment: "local" }, operand: FLAG });

describe("flag activate writes nothing when the gate refuses a confirmed record of a failed shared run", () => {
  it("exits 1, leaving the overlay and the ledger unchanged", async () => {
    const { context, writeFile } = flagContext();
    expect(await activate.run(context)).toBe(1);
    expect(writeFile).not.toHaveBeenCalled();
    expect(openLedger).not.toHaveBeenCalled();
  });

  it("names the refused record in its error", async () => {
    const { context, err } = flagContext();
    expect(await activate.run(context)).toBe(1);
    expect(err()).toContain(REASON);
  });

  it("leaves out the chart lock sentence, which is not the fix for a failed shared run", async () => {
    const { context, err } = flagContext();
    expect(await activate.run(context)).toBe(1);
    expect(err()).toBe(
      `No live run of ${FLAG} in local counts, so ${OVERLAY} is unchanged: ${REASON}.\n`,
    );
    expect(err()).not.toContain("release chart lock");
  });
});
