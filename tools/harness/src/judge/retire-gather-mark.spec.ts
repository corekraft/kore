import { beforeEach, describe, expect, it, vi } from "vitest";
import { activationProof } from "../flag/index.js";
import { Ledger } from "../ledger/index.js";
import { bundleMainRoot, type CommandContext } from "../runtime/index.js";
import { parseExpandPr } from "./parse-expand-pr.js";
import {
  markedFlagsOf,
  outcomeOf,
  overlayOffFlagsOf,
  retiredFlagsOf,
  retirementMismatch,
  retirementRefusals,
  unrelatedDropsOf,
  unrelatedMismatch,
  unrelatedOverlayDropsOf,
} from "./retire-precheck.js";
import {
  retirementOf,
  type RetireRead,
  withRetirement,
} from "./retire-gather.js";
import { readBaseRules, readHeadRecords } from "./retire-reads.js";

vi.mock("../flag/index.js", () => ({
  activationProof: vi.fn(),
  LOCAL_ENVIRONMENT: "local",
}));
vi.mock("../ledger/index.js", () => ({
  DEFAULT_LEDGER: "ledger.jsonl",
  Ledger: vi.fn(),
}));
vi.mock("../runtime/index.js", () => ({ bundleMainRoot: vi.fn() }));
vi.mock("./parse-expand-pr.js", () => ({ parseExpandPr: vi.fn() }));
vi.mock("./retire-precheck.js", () => ({
  RULE_FLAG: "flag-retire-local",
  markedFlagsOf: vi.fn(),
  overlayOffFlagsOf: vi.fn(),
  outcomeOf: vi.fn(),
  retiredFlagsOf: vi.fn(),
  retirementMismatch: vi.fn(),
  retirementRefusals: vi.fn(),
  unrelatedDropsOf: vi.fn(),
  unrelatedMismatch: vi.fn(),
  unrelatedOverlayDropsOf: vi.fn(),
}));
vi.mock("./retire-reads.js", () => ({
  readBaseRules: vi.fn(),
  readHeadRecords: vi.fn(),
}));

const FLAG = "ingress-agentgateway";
const OTHER = "vps-only-flag";
const REFUSAL = "reason";
const REFUSED_MISMATCH = "expand-contract, but the retirement is refused";
const api = vi.fn(() => Promise.resolve(""));
const deps = { fs: "fs", clock: "clock", ids: "ids" };

function readOf(): RetireRead {
  return {
    context: { deps } as unknown as CommandContext,
    root: "/root",
    repo: "corekraft/kore",
    api,
    view: { baseSha: "base", headSha: "head" },
    files: [],
    declaration: { pattern: "expand-contract", expandStep: 547 },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(Ledger).mockImplementation(function () {
    return {
      list: () => Promise.resolve({ events: [], skipped: 0 }),
    } as unknown as Ledger;
  });
  vi.mocked(bundleMainRoot).mockResolvedValue("/main");
  vi.mocked(markedFlagsOf).mockReturnValue([FLAG]);
  vi.mocked(overlayOffFlagsOf).mockReturnValue([]);
  vi.mocked(retiredFlagsOf).mockReturnValue([]);
  vi.mocked(unrelatedDropsOf).mockReturnValue([]);
  vi.mocked(unrelatedOverlayDropsOf).mockReturnValue([]);
  vi.mocked(unrelatedMismatch).mockReturnValue("unrelated");
  vi.mocked(readBaseRules).mockResolvedValue({
    features: { "flag-retire-local": true, [FLAG]: true },
    entries: [],
  });
  vi.mocked(readHeadRecords).mockResolvedValue({
    records: {
      list: () => Promise.resolve([]),
      source: () => Promise.resolve(""),
    },
    fields: [],
  });
  vi.mocked(activationProof).mockResolvedValue({
    proof: undefined,
    refused: [],
  });
  vi.mocked(outcomeOf).mockReturnValue("proven");
  vi.mocked(retirementRefusals).mockReturnValue([]);
  vi.mocked(retirementMismatch).mockReturnValue(REFUSED_MISMATCH);
  vi.mocked(parseExpandPr).mockReturnValue({ mergedAt: "2026-12-01" });
});

describe("retirementOf for a harness flag retired by its catalog mark", () => {
  it("accepts a marked flag that no removed flag accompanies", async () => {
    expect(await retirementOf(readOf())).toEqual({ accepted: true });
  });

  it("checks a marked flag in the marked mode", async () => {
    await retirementOf(readOf());

    expect(retirementRefusals).toHaveBeenCalledWith(
      expect.objectContaining({ flag: FLAG, mode: "marked" }),
    );
  });

  it("checks a removed flag in the removed mode alongside a marked flag", async () => {
    vi.mocked(retiredFlagsOf).mockReturnValue([OTHER]);

    await retirementOf(readOf());

    expect(retirementRefusals).toHaveBeenCalledWith(
      expect.objectContaining({ flag: OTHER, mode: "removed" }),
    );
    expect(retirementRefusals).toHaveBeenCalledWith(
      expect.objectContaining({ flag: FLAG, mode: "marked" }),
    );
  });

  it("counts a marked flag as retired when it checks for unrelated catalog removals", async () => {
    const read = readOf();
    await retirementOf(read);

    expect(unrelatedDropsOf).toHaveBeenCalledWith(read.files, [FLAG]);
  });

  it("names the marked flag and its own reason when a condition fails", async () => {
    vi.mocked(retirementRefusals).mockReturnValue([REFUSAL]);

    expect(await retirementOf(readOf())).toEqual({
      accepted: false,
      mismatch: REFUSED_MISMATCH,
    });
    expect(retirementMismatch).toHaveBeenCalledWith([
      { flag: FLAG, reasons: [REFUSAL] },
    ]);
  });
});

describe("withRetirement for a mark-only diff that already matches the pattern", () => {
  it("refuses the verdict when the retirement is refused, since the diff alone matches the pattern", () => {
    expect(
      withRetirement(
        { patternMatches: true },
        { accepted: false, mismatch: REFUSAL },
      ),
    ).toEqual({ patternMatches: false, patternMismatch: REFUSAL });
  });
});

describe("retirementOf for the local overlay entries of a retirement", () => {
  it("passes only the removed flags to the overlay-drop check, since a marked flag keeps its overlay entry", async () => {
    vi.mocked(retiredFlagsOf).mockReturnValue([OTHER]);
    const read = readOf();
    await retirementOf(read);

    expect(unrelatedOverlayDropsOf).toHaveBeenCalledWith(
      read.files,
      [OTHER],
      [],
    );
  });

  it("refuses a marked flag whose local overlay entry is not true at the head", async () => {
    vi.mocked(overlayOffFlagsOf).mockReturnValue([FLAG]);
    await retirementOf(readOf());

    expect(retirementRefusals).toHaveBeenCalledWith(
      expect.objectContaining({
        flag: FLAG,
        mode: "marked",
        overlayAtHead: false,
      }),
    );
  });
});
