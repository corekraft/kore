import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  keepsLocalEntry,
  parseManifest,
  readManifestText,
  remainingReferences,
  retireRefusals,
} from "../flag/index.js";
import type { ManifestEntry, ReleaseLock, RetireFacts } from "../flag/index.js";
import type { Ledger } from "../ledger/index.js";
import type { CommandContext } from "../runtime/index.js";
import { fakeContext, NOW } from "./command-support.js";
import { guarded, releaseLock, root } from "./flag-command-helpers.js";
import { openLedger } from "./ledger-commands.js";
import { retireEdits, type RetireEdits } from "./flag-retire-edits.js";
import { retireFactsOf } from "./flag-retire-facts.js";
import { retiredEvent, writeEditsThen } from "./flag-retire-write.js";
import { retire } from "./flag-retire-command.js";

vi.mock("../flag/index.js", () => ({
  FlagError: class extends Error {},
  parseManifest: vi.fn(),
  readManifestText: vi.fn(),
  remainingReferences: vi.fn(),
  keepsLocalEntry: vi.fn(),
  retireRefusals: vi.fn(),
}));
vi.mock("./flag-command-helpers.js", () => ({
  guarded: vi.fn(),
  releaseLock: vi.fn(),
  root: vi.fn(),
}));
vi.mock("./ledger-commands.js", () => ({ openLedger: vi.fn() }));
vi.mock("./flag-retire-facts.js", () => ({ retireFactsOf: vi.fn() }));
vi.mock("./flag-retire-edits.js", () => ({ retireEdits: vi.fn() }));
vi.mock("./flag-retire-write.js", () => ({
  retiredEvent: vi.fn(),
  writeEditsThen: vi.fn(),
}));

const FLAG = "suborg-tenancy";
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
  kept: [],
  manifest: {
    path: "infra/catalog/flags.yaml",
    original: MANIFEST_TEXT,
    text: "MANIFEST WITHOUT",
  },
};
const EVENT = {
  source: "claude",
  kind: "flag.retired",
  occurredAt: "EVENT TIME",
  label: "EVENT LABEL",
};
const LOCK = { charts: {} } as unknown as ReleaseLock;

function acceptingLedger(): Ledger {
  const record = vi.fn((input: unknown) =>
    Promise.resolve({ ok: true as const, event: input }),
  );
  return { record, list: vi.fn() } as unknown as Ledger;
}

const retireContext = (overrides: Partial<CommandContext> = {}) =>
  fakeContext({ operand: FLAG, ...overrides });

const facts = (): RetireFacts => ({
  flag: FLAG,
  entry: ENTRY,
  environments: [],
  reverts: [],
  soakDays: 14,
  now: new Date(NOW),
  localRule: false,
  requiredBy: [],
});

beforeEach(() => {
  vi.mocked(guarded).mockImplementation((_context, action) => action());
  vi.mocked(root).mockResolvedValue("/repo");
  vi.mocked(releaseLock).mockResolvedValue(LOCK);
  vi.mocked(readManifestText).mockResolvedValue(MANIFEST_TEXT);
  vi.mocked(parseManifest).mockReturnValue([ENTRY]);
  vi.mocked(openLedger).mockResolvedValue({ ledger: acceptingLedger() });
  vi.mocked(retireFactsOf).mockResolvedValue(facts());
  vi.mocked(retireRefusals).mockReturnValue([]);
  vi.mocked(keepsLocalEntry).mockReturnValue(false);
  vi.mocked(retireEdits).mockResolvedValue(EDITS);
  vi.mocked(retiredEvent).mockReturnValue(EVENT);
  vi.mocked(remainingReferences).mockResolvedValue([]);
  vi.mocked(writeEditsThen).mockImplementation((_fs, _base, _edits, commit) =>
    commit(),
  );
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
    expect(readManifestText).toHaveBeenCalledWith(context.deps.fs, "/repo");
    expect(parseManifest).toHaveBeenCalledWith(MANIFEST_TEXT);
    expect(retireEdits).toHaveBeenCalledWith(
      context.deps.fs,
      "/repo",
      FLAG,
      MANIFEST_TEXT,
      false,
    );
  });
});

describe("flag retire under the local rule: the output", () => {
  it("names what the local rule kept, and leaves the kept files out of the references", async () => {
    vi.mocked(keepsLocalEntry).mockReturnValue(true);
    const kept = "infra/environments/local/environment.yaml";
    vi.mocked(retireEdits).mockResolvedValue({
      overlays: [],
      kept: [kept, EDITS.manifest.path],
      manifest: EDITS.manifest,
    });
    vi.mocked(remainingReferences).mockResolvedValue([
      { path: kept, line: 3, text: "x" },
      { path: "tools/kore/src/x.ts", line: 12, text: "y" },
    ]);
    const { context, out } = retireContext();
    expect(await retire.run(context)).toBe(0);
    expect(out()).toContain(
      `Retired flag ${FLAG}: marked retired in ${EDITS.manifest.path}; flag.retired recorded.`,
    );
    expect(out()).toContain(`Kept ${FLAG} in ${kept}, ${EDITS.manifest.path}`);
    expect(out()).toContain("  tools/kore/src/x.ts:12: y");
    expect(out()).not.toContain(`${kept}:3`);
  });
});
