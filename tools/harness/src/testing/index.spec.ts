import { expect, test, vi } from "vitest";
import * as testing from "./index.js";
import { cleanGitEnv } from "./git-env.js";
import { harness } from "./records-support.js";
import { FakeRunner } from "./runner-support.js";

const { stubs } = vi.hoisted(() => ({
  stubs: (...names: string[]) =>
    Object.fromEntries(names.map((name) => [name, vi.fn()])),
}));

vi.mock("./adr-support.js", () =>
  stubs("ANCHOR", "PLAN", "MemoryFs", "adrFile", "fixture", "INDEX", "NEW"),
);
vi.mock("./cli-support.js", () => stubs("testHarness"));
vi.mock("../terminal/contract-support.js", () => stubs("terminalContract"));
vi.mock("./delta-support.js", () => stubs("entry", "fakeDeps", "planText"));
vi.mock("./filesystem-support.js", () => stubs("MemoryFileSystem"));
vi.mock("./flag-support.js", () =>
  stubs("OVERLAY", "activate", "overlay", "provenIdea", "repository"),
);
vi.mock("./flow-support.js", () =>
  stubs("T0", "at", "finishedIdea", "mainSplit"),
);
vi.mock("./git-env.js", () => stubs("cleanGitEnv"));
vi.mock("./guard-support.js", () =>
  stubs(
    "allowed",
    "bash",
    "blocked",
    "decide",
    "decideFrom",
    "edit",
    "read",
    "root",
    "vitestConfig",
    "write",
  ),
);
vi.mock("./guardrail-support.js", () =>
  stubs("committedInventory", "committedInventoryText", "inventoryWith"),
);
vi.mock("./kb-support.js", () =>
  stubs(
    "adrFrontmatter",
    "check",
    "cleanTree",
    "contextMapOwning",
    "fakeDeps",
    "ideaFields",
    "ideaFile",
    "messages",
    "planFrontmatter",
    "usage",
  ),
);
vi.mock("./ledger-support.js", () => stubs("ledgerEvents"));
vi.mock("./memory-filesystem-support.js", () =>
  stubs("MemoryFileSystem", "hasMatchUnder"),
);
vi.mock("./outcome-support.js", () =>
  stubs(
    "GH_USER",
    "ISSUE",
    "LEDGER",
    "PATH",
    "fakeGh",
    "ghWrites",
    "linked",
    "record",
    "withFlag",
  ),
);
vi.mock("./records-support.js", () =>
  stubs("INDEX", "NEW", "ROOT", "harness", "ideaText", "newArgs", "seeded"),
);
vi.mock("./runner-support.js", () => stubs("FakeRunner"));
vi.mock("./session-close-support.js", () =>
  stubs("gitCommon", "herdrCalls", "layoutOf", "stateFile"),
);
vi.mock("./ruleset-support.js", () =>
  stubs(
    "CANDIDATE",
    "CHECKS",
    "DECLARED",
    "DELETION",
    "LOCK",
    "REPO",
    "body",
    "checksRule",
    "declared",
    "inventory",
    "liveCandidate",
    "liveMain",
    "mutations",
    "prRule",
    "rulesetRepo",
    "sent",
    "sync",
  ),
);

const EXPORTS = [
  "ADR_INDEX",
  "ADR_NEW",
  "ANCHOR",
  "CANDIDATE",
  "CHECKS",
  "DECLARED",
  "DELETION",
  "FakeRunner",
  "GH_USER",
  "INDEX",
  "ISSUE",
  "LEDGER",
  "LEDGER_FILE",
  "ledgerHarness",
  "LOCK",
  "ledgerEvents",
  "CORPUS",
  "ORDINARY",
  "HELP_ALLOWED",
  "HELP_REFUSED_FLAG_OFF",
  "HELP_STILL_REFUSED",
  "MemoryFs",
  "MemoryFileSystem",
  "MemoryArchiveFiles",
  "MANIFEST",
  "NEW",
  "OVERLAY",
  "PATH",
  "PLAN",
  "REPO",
  "ROOT",
  "RootedMemoryFileSystem",
  "T0",
  "TICK_BODY",
  "TICK_PLAN_FILE",
  "activate",
  "activePlan",
  "adrFile",
  "adrFrontmatter",
  "allowed",
  "at",
  "bash",
  "blocked",
  "body",
  "check",
  "checksRule",
  "cleanGitEnv",
  "cleanTree",
  "committedInventory",
  "contextMapOwning",
  "committedInventoryText",
  "decide",
  "decideFrom",
  "declared",
  "edit",
  "entry",
  "fakeDeltaDeps",
  "fakeDeps",
  "fakeGh",
  "finishedIdea",
  "fixture",
  "flagManifest",
  "gitCommon",
  "ghWrites",
  "harness",
  "hasMatchUnder",
  "ideaFields",
  "ideaFile",
  "ideaText",
  "inventory",
  "inventoryWith",
  "linked",
  "liveCandidate",
  "liveMain",
  "mainSplit",
  "messages",
  "mutations",
  "newArgs",
  "overlay",
  "planFrontmatter",
  "planHarness",
  "planText",
  "prRule",
  "provenIdea",
  "read",
  "record",
  "repository",
  "root",
  "rulesetRepo",
  "seeded",
  "sent",
  "stateFile",
  "sync",
  "testHarness",
  "tickPlan",
  "usage",
  "vitestConfig",
  "withFlag",
  "write",
  "defaultDirs",
  "extendSpan",
  "indexTranscripts",
  "lastRetrospective",
  "parseTranscript",
  "readTranscripts",
  "releaseWorkflow",
  "repoTranscriptDirs",
  "scan",
  "transcriptSource",
  "stubHelp",
  "terminalContract",
  "summarizeError",
  "windowStart",
];

test("the testing barrel exposes exactly the fakes and fixtures its support files define", () => {
  expect(Object.keys(testing).sort()).toEqual([...EXPORTS].sort());
});

test("the testing barrel re-exports each support file's own function, not a copy", () => {
  expect(testing.cleanGitEnv).toBe(cleanGitEnv);
  expect(testing.harness).toBe(harness);
  expect(testing.FakeRunner).toBe(FakeRunner);
});
