import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CommandContext, Runner } from "../runtime/index.js";
import {
  castAudit,
  closingAudit,
  gatherChecks,
  gatherExpandStep,
  gatherGuardrailChanges,
  hostnameClaims,
  lengthAudit,
  readIdentity,
  type PrView,
} from "./checks.js";
import {
  HEAD,
  REVIEWERS,
  ok,
  review,
  rollupCheck,
  runList,
  runView,
  view,
} from "./checks-support.js";
import { flagSources, withManifestSides } from "./manifest-source.js";
import { precheck } from "./precheck.js";
import { fakeDeps } from "./precheck-support.js";
import { readDiff, readPr } from "./pr-read.js";

vi.mock("./checks.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./checks.js")>()),
  castAudit: vi.fn(),
  closingAudit: vi.fn(),
  gatherChecks: vi.fn(),
  gatherExpandStep: vi.fn(),
  gatherGuardrailChanges: vi.fn(),
  hostnameClaims: vi.fn(),
  lengthAudit: vi.fn(),
  readIdentity: vi.fn(),
}));
vi.mock("./manifest-source.js");
vi.mock("./pr-read.js");

const ROOT = "/repo";
const REPO = "corekraft/kore";
const PR = 42;
const KORE_FILES = "infra/environments";
const NO_BEHAVIOUR = "Safety pattern: no-behaviour-change";
const NOT_FOUND = { stdout: "", stderr: "gh: Not Found (HTTP 404)", code: 1 };

const runner = { run: vi.fn<Runner["run"]>() };
const context = (): CommandContext => ({
  json: false,
  options: {},
  deps: fakeDeps(runner),
});
const app = () => precheck(context(), ROOT, REPO, PR, REVIEWERS, { app: true });

function answer(args: readonly string[]) {
  if (args[0] === "api") {
    return ok("{}");
  }
  if (args[1] === "list") {
    return runList([{ id: 9, headSha: HEAD }]);
  }
  return runView([{ name: "full", conclusion: "success" }]);
}

const greenPr = (body: string): PrView =>
  view({
    body,
    rollup: [rollupCheck("check")],
    comments: [review("principles-review: No violations.")],
  });

const readsOf = (): string[] =>
  runner.run.mock.calls.flatMap(([, args]) => [...args]);

beforeEach(() => {
  runner.run.mockReset();
  runner.run.mockImplementation((_command, args) =>
    Promise.resolve(answer(args)),
  );
  vi.mocked(readPr).mockResolvedValue(greenPr(NO_BEHAVIOUR));
  vi.mocked(readDiff).mockResolvedValue({ text: "", local: false });
  vi.mocked(flagSources).mockClear();
  vi.mocked(withManifestSides).mockClear();
  vi.mocked(readIdentity).mockClear();
  vi.mocked(hostnameClaims).mockClear();
  vi.mocked(gatherExpandStep).mockClear();
  vi.mocked(gatherGuardrailChanges).mockClear();
  vi.mocked(lengthAudit).mockClear();
  vi.mocked(castAudit).mockClear();
  vi.mocked(closingAudit).mockClear();
  vi.mocked(gatherChecks).mockClear();
});

describe("precheck in app mode is ready from the declaration and the app checks", () => {
  it("is ok, with patternMatches true and no scan key, when the declaration and the checks pass", async () => {
    const report = await app();
    expect(report.ok).toBe(true);
    expect(report.patternMatches).toBe(true);
    expect(report.pattern).toBe("no-behaviour-change");
    expect(Object.keys(report.checks ?? {})).not.toContain("scan");
  });

  it("names in unverified that the pattern is not compared with the diff", async () => {
    const report = await app();
    expect(report.unverified).toEqual([
      expect.stringContaining("not compared with the diff"),
    ]);
  });

  it("reads no kore file: no call reads infra/environments, and no kore read runs", async () => {
    await app();
    expect(readsOf().some((arg) => arg.includes(KORE_FILES))).toBe(false);
    expect(flagSources).not.toHaveBeenCalled();
    expect(withManifestSides).not.toHaveBeenCalled();
    expect(readIdentity).not.toHaveBeenCalled();
    expect(hostnameClaims).not.toHaveBeenCalled();
    expect(gatherExpandStep).not.toHaveBeenCalled();
    expect(gatherGuardrailChanges).not.toHaveBeenCalled();
    expect(lengthAudit).not.toHaveBeenCalled();
    expect(castAudit).not.toHaveBeenCalled();
    expect(closingAudit).not.toHaveBeenCalled();
    expect(gatherChecks).not.toHaveBeenCalled();
  });

  it.each([
    ["feature-flagged", "Safety pattern: feature-flagged"],
    ["none", "Safety pattern: none\nReason: Documentation only."],
  ])(
    "reads no flag source for a %s declaration, so it reads nothing under infra/environments",
    async (_pattern, body) => {
      vi.mocked(readPr).mockResolvedValue(greenPr(body));
      await app();
      expect(flagSources).not.toHaveBeenCalled();
      expect(readsOf().some((arg) => arg.includes(KORE_FILES))).toBe(false);
    },
  );
});

describe("precheck in app mode refuses an invalid declaration as platform mode does", () => {
  it("is not ok, gives the declaration reason, and reads no check", async () => {
    vi.mocked(readPr).mockResolvedValue(greenPr("Safety pattern: nope"));
    const report = await app();
    expect(report.ok).toBe(false);
    expect(report.declaration.ok).toBe(false);
    expect(report.declaration.reason).toContain(
      'Unknown safety pattern "nope"',
    );
    expect(runner.run).not.toHaveBeenCalled();
  });
});

describe("precheck in app mode reports the checks gatherAppChecks returns", () => {
  it("is not ok when a check fails, with that check's result", async () => {
    vi.mocked(readPr).mockResolvedValue({
      ...greenPr(NO_BEHAVIOUR),
      rollup: [],
    });
    const report = await app();
    expect(report.ok).toBe(false);
    expect(report.checks?.ci.result).toBe("missing");
  });

  it("keeps the absent-workflow note in unverified, and that note does not block", async () => {
    runner.run.mockResolvedValueOnce(NOT_FOUND);
    const report = await app();
    expect(report.ok).toBe(true);
    expect(report.unverified).toContainEqual(
      "full run: full.yml not on the default branch yet",
    );
  });
});
