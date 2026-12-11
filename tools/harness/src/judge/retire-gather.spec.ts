import { beforeEach, describe, expect, it, vi } from "vitest";
import { activationProof } from "../flag/index.js";
import { Ledger } from "../ledger/index.js";
import { bundleMainRoot, type CommandContext } from "../runtime/index.js";
import type { ManifestEntry } from "../flag/index.js";
import type { Api } from "./manifest-source.js";
import { parseExpandPr } from "./parse-expand-pr.js";
import {
  outcomeOf,
  retiredFlagsOf,
  retirementMismatch,
  retirementRefusals,
  unrelatedDropsOf,
  unrelatedMismatch,
  unrelatedOverlayDropsOf,
} from "./retire-precheck.js";
import { readBaseRules, readHeadRecords } from "./retire-reads.js";
import {
  retirementOf,
  type RetireRead,
  withRetirement,
} from "./retire-gather.js";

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

const PATTERN_MISMATCH = "deletes 1 file(s); that is a contract step";
const REFUSAL =
  "expand-contract, but the retirement of FLAG is refused: reason";

describe("withRetirement", () => {
  it("keeps the pattern mismatch and adds the retirement refusal after it", () => {
    expect(
      withRetirement(
        { patternMatches: false, patternMismatch: PATTERN_MISMATCH },
        { accepted: false, mismatch: REFUSAL },
      ),
    ).toEqual({
      patternMatches: false,
      patternMismatch: `${PATTERN_MISMATCH}; ${REFUSAL}`,
    });
  });

  it("states the retirement refusal alone when the verdict has no pattern mismatch", () => {
    expect(
      withRetirement(
        { patternMatches: false },
        { accepted: false, mismatch: REFUSAL },
      ),
    ).toEqual({ patternMatches: false, patternMismatch: REFUSAL });
  });

  it("leaves a verdict that already matches the pattern unchanged", () => {
    const verdict = { patternMatches: true };
    expect(
      withRetirement(verdict, { accepted: false, mismatch: REFUSAL }),
    ).toBe(verdict);
  });

  it("leaves the verdict unchanged when the retirement is accepted", () => {
    const verdict = {
      patternMatches: false,
      patternMismatch: PATTERN_MISMATCH,
    };
    expect(withRetirement(verdict, { accepted: true })).toBe(verdict);
  });
});

const FLAG = "ingress-agentgateway";
const OTHER = "vps-only-flag";
const REPO = "corekraft/kore";
const BASE = "base-sha";
const HEAD = "head-sha";
const MAIN = "/main";
const EXPAND_STEP = 547;
const MERGED = "2026-12-01T00:00:00Z";
const UNRELATED_MISMATCH = "expand-contract, but the diff also removes OTHER";
const REFUSED_MISMATCH = "expand-contract, but the retirement is refused";

const catalogEntry = (name: string): ManifestEntry => ({
  name,
  kind: "feature",
  applies: ["local"],
  requires: [],
  pending: false,
  notApplicable: [],
});

const api = vi.fn<Api>(() => Promise.resolve(""));
const deps = { fs: "fs", clock: "clock", ids: "ids" };
const headFields = [new Map([["Flag", FLAG]])];
const ledgerList = vi.fn(() => Promise.resolve({ events: [], skipped: 0 }));

function readOf(overrides: Partial<RetireRead> = {}): RetireRead {
  return {
    context: { deps } as unknown as CommandContext,
    root: "/root",
    repo: REPO,
    api,
    view: { baseSha: BASE, headSha: HEAD },
    files: [],
    declaration: { pattern: "expand-contract", expandStep: EXPAND_STEP },
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  api.mockReset();
  api.mockResolvedValue("");
  ledgerList.mockResolvedValue({ events: [], skipped: 0 });
  vi.mocked(Ledger).mockImplementation(function () {
    return { list: ledgerList } as unknown as Ledger;
  });
  vi.mocked(bundleMainRoot).mockResolvedValue(MAIN);
  vi.mocked(retiredFlagsOf).mockReturnValue([FLAG]);
  vi.mocked(unrelatedDropsOf).mockReturnValue([]);
  vi.mocked(unrelatedOverlayDropsOf).mockReturnValue([]);
  vi.mocked(unrelatedMismatch).mockReturnValue(UNRELATED_MISMATCH);
  vi.mocked(readBaseRules).mockResolvedValue({
    features: { "flag-retire-local": true, [FLAG]: true },
    entries: [catalogEntry(FLAG)],
  });
  vi.mocked(readHeadRecords).mockResolvedValue({
    records: {
      list: () => Promise.resolve([]),
      source: () => Promise.resolve(""),
    },
    fields: headFields,
  });
  vi.mocked(activationProof).mockResolvedValue({
    proof: undefined,
    refused: [],
  });
  vi.mocked(outcomeOf).mockReturnValue("proven");
  vi.mocked(retirementRefusals).mockReturnValue([]);
  vi.mocked(retirementMismatch).mockReturnValue(REFUSED_MISMATCH);
  vi.mocked(parseExpandPr).mockReturnValue({ mergedAt: MERGED });
});

describe("retirementOf, before any read of the base", () => {
  it("reads nothing and gives no verdict when the pattern is not expand-contract", async () => {
    const verdict = await retirementOf(
      readOf({
        declaration: { pattern: "no-behaviour-change", expandStep: undefined },
      }),
    );

    expect(verdict).toBeUndefined();
    expect(api).not.toHaveBeenCalled();
    expect(readBaseRules).not.toHaveBeenCalled();
  });

  it("gives no verdict when the diff retires no flag", async () => {
    vi.mocked(retiredFlagsOf).mockReturnValue([]);

    expect(await retirementOf(readOf())).toBeUndefined();
    expect(readBaseRules).not.toHaveBeenCalled();
  });

  it("refuses before reading the base when the diff removes a catalog entry that no retirement covers", async () => {
    vi.mocked(unrelatedDropsOf).mockReturnValue([OTHER]);

    expect(await retirementOf(readOf())).toEqual({
      accepted: false,
      mismatch: UNRELATED_MISMATCH,
    });
    expect(unrelatedMismatch).toHaveBeenCalledWith([OTHER]);
    expect(readBaseRules).not.toHaveBeenCalled();
    expect(api).not.toHaveBeenCalled();
  });

  it("refuses when an environment overlay removes a flag that no retirement covers", async () => {
    vi.mocked(unrelatedOverlayDropsOf).mockReturnValue([OTHER]);

    expect(await retirementOf(readOf())).toEqual({
      accepted: false,
      mismatch: UNRELATED_MISMATCH,
    });
    expect(retirementRefusals).not.toHaveBeenCalled();
  });

  it("checks overlay removals against the flags the base catalog declares", async () => {
    const read = readOf();
    await retirementOf(read);

    expect(unrelatedOverlayDropsOf).toHaveBeenCalledWith(
      read.files,
      [FLAG],
      [FLAG],
    );
  });
});

describe("retirementOf, the verdict", () => {
  it("accepts the retirement when every condition holds", async () => {
    expect(await retirementOf(readOf())).toEqual({ accepted: true });
    expect(retirementMismatch).not.toHaveBeenCalled();
  });

  it("refuses, naming the refused flag and each reason, when a condition fails", async () => {
    vi.mocked(retirementRefusals).mockReturnValue(["no recorded activation"]);

    expect(await retirementOf(readOf())).toEqual({
      accepted: false,
      mismatch: REFUSED_MISMATCH,
    });
    expect(retirementMismatch).toHaveBeenCalledWith([
      { flag: FLAG, reasons: ["no recorded activation"] },
    ]);
  });

  it("names only the flags whose conditions fail, each with its own reasons", async () => {
    vi.mocked(retiredFlagsOf).mockReturnValue([FLAG, OTHER]);
    vi.mocked(retirementRefusals).mockImplementation((facts) =>
      facts.flag === OTHER ? ["the flag is off at the base"] : [],
    );

    await retirementOf(readOf());

    expect(retirementMismatch).toHaveBeenCalledWith([
      { flag: OTHER, reasons: ["the flag is off at the base"] },
    ]);
  });

  it("tells the refusal rule why the local proof was refused, and the outcome it reads", async () => {
    vi.mocked(activationProof).mockResolvedValue({
      proof: undefined,
      refused: ["a Charts line names no lock kind"],
    });
    vi.mocked(outcomeOf).mockReturnValue("unconfirmed");

    await retirementOf(readOf());

    expect(outcomeOf).toHaveBeenCalledWith(FLAG, false, headFields);
    expect(retirementRefusals).toHaveBeenCalledWith(
      expect.objectContaining({
        outcome: "unconfirmed",
        proofRefused: ["a Charts line names no lock kind"],
      }),
    );
  });
});

describe("retirementOf, the facts it reads", () => {
  it("reads the ledger of the main checkout, not the worktree", async () => {
    await retirementOf(readOf());

    expect(Ledger).toHaveBeenCalledWith(
      deps.fs,
      deps.clock,
      deps.ids,
      `${MAIN}/ledger.jsonl`,
    );
  });

  it.each([
    [`${FLAG}@local`, true],
    [`${FLAG}@vps`, false],
  ])(
    "counts a flag as activated only when the ledger names it in local (label %s)",
    async (label, activated) => {
      ledgerList.mockResolvedValue({
        events: [{ label }] as never,
        skipped: 0,
      });

      await retirementOf(readOf());

      expect(retirementRefusals).toHaveBeenCalledWith(
        expect.objectContaining({ activated }),
      );
    },
  );
});

describe("retirementOf, the expand step", () => {
  it.each([
    [MERGED, true],
    [undefined, false],
  ])(
    "counts an expand step as merged only when its pull request has a merge time (mergedAt %s)",
    async (mergedAt, merged) => {
      vi.mocked(parseExpandPr).mockReturnValue({ mergedAt });

      await retirementOf(readOf());

      expect(api).toHaveBeenCalledWith([
        "pr",
        "view",
        String(EXPAND_STEP),
        "--json",
        "mergedAt",
        "--repo",
        REPO,
      ]);
      expect(retirementRefusals).toHaveBeenCalledWith(
        expect.objectContaining({
          expandStep: EXPAND_STEP,
          expandMerged: merged,
        }),
      );
    },
  );

  it("reads no expand step when the pull request names none", async () => {
    await retirementOf(
      readOf({
        declaration: { pattern: "expand-contract", expandStep: undefined },
      }),
    );

    expect(api).not.toHaveBeenCalled();
    expect(retirementRefusals).toHaveBeenCalledWith(
      expect.objectContaining({ expandStep: undefined, expandMerged: false }),
    );
  });
});
