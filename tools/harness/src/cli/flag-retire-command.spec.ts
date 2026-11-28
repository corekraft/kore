// Docs: docs/decisions/0149-a-feature-flag-retires-after-it-soaks-on-in-every-environment-it-applies-to.md
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  FlagError,
  parseManifest,
  readManifestText,
  remainingReferences,
  retireRefusals,
} from "../flag/index.js";
import type { ManifestEntry, RetireFacts } from "../flag/index.js";
import type { Ledger } from "../ledger/index.js";
import type { CommandContext } from "../runtime/index.js";
import { fakeContext, NOW } from "./command-support.js";
import { openLedger } from "./ledger-commands.js";
import { retireEdits, type RetireEdits } from "./flag-retire-edits.js";
import { retireFactsOf } from "./flag-retire-facts.js";
import { writeEditsThen } from "./flag-retire-write.js";
import { retire } from "./flag-retire-command.js";

vi.mock("../flag/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flag/index.js")>()),
  parseManifest: vi.fn(),
  readManifestText: vi.fn(),
  remainingReferences: vi.fn(),
  retireRefusals: vi.fn(),
}));
vi.mock("./ledger-commands.js");
vi.mock("./flag-retire-facts.js");
vi.mock("./flag-retire-edits.js");
vi.mock("./flag-retire-write.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./flag-retire-write.js")>()),
  writeEditsThen: vi.fn(),
}));

const FLAG = "suborg-tenancy";
const FAILED = 1;
const MANIFEST_TEXT = '{ "retireSoakDays": 14, "flags": [] }';
const ENTRY: ManifestEntry = {
  name: FLAG,
  kind: "feature",
  applies: ["local"],
  requires: [],
  pending: false,
  notApplicable: [],
};
const EDITS: RetireEdits = {
  overlays: [
    {
      path: "infra/environments/local/environment.yaml",
      original: "OVERLAY BEFORE",
      text: "OVERLAY WITHOUT",
    },
  ],
  manifest: {
    path: "infra/catalog/flags.yaml",
    original: MANIFEST_TEXT,
    text: "MANIFEST WITHOUT",
  },
};
const SEARCH_FAILED = `Cannot search the checkout for ${FLAG}: fatal: not a git repository. Fix the checkout, then rerun.`;

/** A ledger that records every event given to it, as the command's own record call sees it. */
function recordingLedger(accept = true) {
  const record = vi.fn((input: unknown) =>
    Promise.resolve(
      accept
        ? { ok: true as const, event: input }
        : { ok: false as const, field: "label", message: "bad label" },
    ),
  );
  return { record, ledger: { record, list: vi.fn() } as unknown as Ledger };
}

/** A command context for `flag retire` with the flag as operand. */
const retireContext = (overrides: Partial<CommandContext> = {}) =>
  fakeContext({ operand: FLAG, ...overrides });

const facts = (): RetireFacts => ({
  flag: FLAG,
  entry: ENTRY,
  environments: [],
  reverts: [],
  soakDays: 14,
  now: new Date(NOW),
});

let ledger = recordingLedger();

beforeEach(() => {
  ledger = recordingLedger();
  vi.mocked(readManifestText).mockResolvedValue(MANIFEST_TEXT);
  vi.mocked(parseManifest).mockReturnValue([ENTRY]);
  vi.mocked(openLedger).mockResolvedValue({ ledger: ledger.ledger });
  vi.mocked(retireFactsOf).mockResolvedValue(facts());
  vi.mocked(retireRefusals).mockReturnValue([]);
  vi.mocked(retireEdits).mockResolvedValue(EDITS);
  vi.mocked(remainingReferences).mockResolvedValue([]);
  // The write helper runs the commit after its writes; its own writes are specified in flag-retire-write.spec.ts.
  vi.mocked(writeEditsThen).mockImplementation((_fs, _base, _edits, commit) =>
    commit(),
  );
});

describe("flag retire refusals before any write", () => {
  it("refuses a command with no flag name, naming the usage, and writes nothing", async () => {
    const { context, err } = retireContext({ operand: undefined });
    expect(await retire.run(context)).toBe(FAILED);
    expect(err()).toBe(
      "Missing flag name; run `harness flag retire <flag>`.\n",
    );
    expect(writeEditsThen).not.toHaveBeenCalled();
    expect(ledger.record).not.toHaveBeenCalled();
  });

  it("refuses an ineligible flag, naming every reason, and writes and records nothing", async () => {
    vi.mocked(retireRefusals).mockReturnValue([
      `${FLAG} is off in local`,
      "the soak after 2026-11-01T00:00:00.000Z ends 2026-11-15T00:00:00.000Z and has not elapsed",
    ]);
    const { context, err } = retireContext();
    expect(await retire.run(context)).toBe(FAILED);
    expect(err()).toBe(
      `${FLAG} is not eligible to retire: ${FLAG} is off in local; the soak after 2026-11-01T00:00:00.000Z ends 2026-11-15T00:00:00.000Z and has not elapsed. No file or ledger event was written.\n`,
    );
    expect(writeEditsThen).not.toHaveBeenCalled();
    expect(ledger.record).not.toHaveBeenCalled();
  });

  it("refuses when the ledger cannot open, before the eligibility check or any write", async () => {
    vi.mocked(openLedger).mockResolvedValue({
      error: "No ledger; run the command from a repository.",
    });
    const { context, err } = retireContext();
    expect(await retire.run(context)).toBe(FAILED);
    expect(err()).toBe("No ledger; run the command from a repository.\n");
    expect(writeEditsThen).not.toHaveBeenCalled();
  });

  it("lets a soak that cannot be read stop the check before any write or event", async () => {
    vi.mocked(retireFactsOf).mockRejectedValue(new Error("no soak"));
    const { context } = retireContext();
    await expect(retire.run(context)).rejects.toThrow("no soak");
    expect(writeEditsThen).not.toHaveBeenCalled();
    expect(ledger.record).not.toHaveBeenCalled();
  });

  it("searches the checkout before any write, so a search that cannot run refuses with nothing written", async () => {
    vi.mocked(remainingReferences).mockRejectedValueOnce(
      new FlagError(SEARCH_FAILED),
    );
    const { context, err } = retireContext();
    expect(await retire.run(context)).toBe(FAILED);
    expect(err()).toBe(`${SEARCH_FAILED}\n`);
    expect(writeEditsThen).not.toHaveBeenCalled();
    expect(ledger.record).not.toHaveBeenCalled();
  });
});

describe("flag retire on an eligible flag: the writes", () => {
  it("hands the rewritten overlay and manifest to the write helper, with the checkout's root", async () => {
    const { context } = retireContext();
    expect(await retire.run(context)).toBe(0);
    expect(writeEditsThen).toHaveBeenCalledWith(
      context.deps.fs,
      "/repo",
      EDITS,
      expect.any(Function),
    );
  });

  it("searches before the write and again after it, and records one flag.retired event after both", async () => {
    const { context } = retireContext();
    expect(await retire.run(context)).toBe(0);
    const searches = vi.mocked(remainingReferences).mock.invocationCallOrder;
    expect(searches).toHaveLength(2);
    expect(searches[0]).toBeLessThan(
      vi.mocked(writeEditsThen).mock.invocationCallOrder[0] ?? 0,
    );
    expect(searches[1]).toBeGreaterThan(
      vi.mocked(writeEditsThen).mock.invocationCallOrder[0] ?? 0,
    );
    expect(ledger.record).toHaveBeenCalledTimes(1);
    expect(ledger.record.mock.invocationCallOrder[0]).toBeGreaterThan(
      searches[1] ?? 0,
    );
    expect(ledger.record).toHaveBeenCalledWith({
      source: "claude",
      kind: "flag.retired",
      occurredAt: NOW,
      label: FLAG,
    });
  });

  it("refuses a rejected event, saying the files were put back so nothing changed, with no advice to skip a rerun", async () => {
    ledger = recordingLedger(false);
    vi.mocked(openLedger).mockResolvedValue({ ledger: ledger.ledger });
    const { context, err } = retireContext();
    expect(await retire.run(context)).toBe(FAILED);
    const message = err();
    expect(message).toBe(
      `${FLAG} is not retired: its flag.retired ledger event was rejected: bad label. The files were put back, so nothing changed: fix the ledger, then rerun.\n`,
    );
    expect(message).not.toContain("do not rerun");
  });

  it("refuses a search after the writes that cannot run, and records no event", async () => {
    vi.mocked(remainingReferences)
      .mockResolvedValueOnce([])
      .mockRejectedValueOnce(new FlagError(SEARCH_FAILED));
    const { context, err } = retireContext();
    expect(await retire.run(context)).toBe(FAILED);
    expect(err()).toBe(`${SEARCH_FAILED}\n`);
    expect(writeEditsThen).toHaveBeenCalledTimes(1);
    expect(ledger.record).not.toHaveBeenCalled();
  });
});

describe("flag retire on an eligible flag: the output", () => {
  it("prints the remaining references, one per line, for the writer to delete", async () => {
    vi.mocked(remainingReferences).mockResolvedValue([
      {
        path: "tools/kore/src/x.ts",
        line: 12,
        text: "flags: ['suborg-tenancy']",
      },
    ]);
    const { context, out } = retireContext();
    expect(await retire.run(context)).toBe(0);
    expect(remainingReferences).toHaveBeenCalledWith(
      context.deps.runner,
      "/repo",
      FLAG,
    );
    expect(out()).toBe(
      [
        `Retired flag ${FLAG}: removed from infra/environments/local/environment.yaml, infra/catalog/flags.yaml; flag.retired recorded.`,
        `Remaining references to ${FLAG} for the writer to delete:`,
        "  tools/kore/src/x.ts:12: flags: ['suborg-tenancy']",
        "",
      ].join("\n"),
    );
  });

  it("says so when no reference to the flag is left", async () => {
    const { context, out } = retireContext();
    await retire.run(context);
    expect(out()).toContain(`No remaining reference to ${FLAG}.`);
  });

  it("prints one JSON object with the rewritten files and the references with --json", async () => {
    vi.mocked(remainingReferences).mockResolvedValue([
      { path: "docs/a.md", line: 7, text: "see it" },
    ]);
    const { context, out } = retireContext({ json: true });
    expect(await retire.run(context)).toBe(0);
    expect(JSON.parse(out())).toEqual({
      flag: FLAG,
      retired: true,
      overlays: ["infra/environments/local/environment.yaml"],
      manifest: "infra/catalog/flags.yaml",
      references: [{ path: "docs/a.md", line: 7, text: "see it" }],
    });
  });

  it("builds the rewrites from the manifest text it judged, so the edit matches the check", async () => {
    const { context } = retireContext();
    await retire.run(context);
    expect(retireEdits).toHaveBeenCalledWith(
      context.deps.fs,
      "/repo",
      FLAG,
      MANIFEST_TEXT,
    );
  });
});
