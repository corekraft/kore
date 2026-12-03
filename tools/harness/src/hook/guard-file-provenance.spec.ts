import { beforeEach, describe, expect, it, vi } from "vitest";
import { isAppendOnly } from "./guard-append-only.js";
import { checkDenyAudit } from "./guard-deny.js";
import { evaluateFile } from "./guard-file.js";
import { loadSopsPatterns } from "./guard-secrets.js";
import {
  allow,
  applyMode,
  block,
  warn,
  weigh,
  type Finding,
  type GuardContext,
  type Hit,
} from "./guard-verdict.js";

vi.mock("./guard-append-only.js", () => ({
  appendOnlyWarn: vi.fn(),
  isAppendOnly: vi.fn(),
}));
vi.mock("./guard-deny.js", () => ({ checkDenyAudit: vi.fn() }));
vi.mock("./guard-leak.js", () => ({ domainLeak: vi.fn(() => null) }));
vi.mock("./guard-guardrails.js", () => ({
  checkGuardrailDemotion: vi.fn(),
  checkSettingsDenyRemoval: vi.fn(),
}));
vi.mock("./guard-ruleset.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./guard-ruleset.js")>()),
  checkRulesetWeakening: vi.fn(),
}));
vi.mock("./guard-secrets.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./guard-secrets.js")>()),
  loadSopsPatterns: vi.fn(),
  secretBlock: vi.fn(),
  sopsBlock: vi.fn(),
}));
vi.mock("./guard-verdict.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./guard-verdict.js")>()),
  applyMode: vi.fn(),
  block: vi.fn(),
  warn: vi.fn(),
  weigh: vi.fn(),
}));

const ROOT = "/repo";
const LOCAL = "infra/environments/local/environment.yaml";
const VPS = "infra/environments/vps/environment.yaml";
const IDEA = "docs/ideas/42.md";
const FLAG_ON = '"features": { "judge-merge": true }';
const PROVENANCE_ON = '"features": { "proof-provenance": true }';
const PROVENANCE_OFF = '"features": { "proof-provenance": false }';
const ENOENT = Object.assign(new Error("ENOENT"), { code: "ENOENT" });

const verdictOf =
  (action: "block" | "warn") =>
  (rule: string, message: string): Hit => ({ action, rule, message });

function ctxWith(files: Record<string, string> = {}): GuardContext {
  const readFile = (path: string) => {
    const text = files[path.slice(`${ROOT}/`.length)];
    return text === undefined ? Promise.reject(ENOENT) : Promise.resolve(text);
  };
  return {
    root: ROOT,
    readFile,
    cwd: ROOT,
    home: "/home/test",
    globMatches: () => Promise.resolve(false),
    modeOf: () => "enforce",
    denyRules: [],
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(applyMode).mockImplementation((finding: Finding) => finding);
  vi.mocked(weigh).mockImplementation((findings) => {
    const first = findings.find((f): f is Hit => f !== null);
    return first ?? allow;
  });
  vi.mocked(warn).mockImplementation(verdictOf("warn"));
  vi.mocked(block).mockImplementation(verdictOf("block"));
  vi.mocked(loadSopsPatterns).mockResolvedValue([]);
  vi.mocked(isAppendOnly).mockReturnValue(false);
  vi.mocked(checkDenyAudit).mockReturnValue([]);
});

describe("the flag-activation command names --path while the local overlay turns proof-provenance on", () => {
  it("names --path with the flagged path when the local overlay has proof-provenance on", async () => {
    await evaluateFile(
      "Write",
      { content: FLAG_ON },
      VPS,
      ctxWith({ [LOCAL]: PROVENANCE_ON }),
    );
    expect(warn).toHaveBeenCalledWith(
      "flag-activation",
      expect.stringContaining("--environment <env> --path <flagged path>"),
    );
  });

  it("leaves --path out when the local overlay has proof-provenance off, or no local overlay", async () => {
    for (const files of [{ [LOCAL]: PROVENANCE_OFF }, {}]) {
      vi.mocked(warn).mockClear();
      await evaluateFile("Write", { content: FLAG_ON }, VPS, ctxWith(files));
      expect(warn).toHaveBeenCalledWith(
        "flag-activation",
        expect.not.stringContaining("--path"),
      );
    }
  });
});

describe("the idea outcome command names --path for a flag live run, which it cannot read the flag of", () => {
  it("says a live run of a flag also takes --path while proof-provenance is on", async () => {
    await evaluateFile(
      "Write",
      { content: "## Outcome\nconfirmed" },
      IDEA,
      ctxWith(),
    );
    expect(warn).toHaveBeenCalledWith(
      "idea-outcome",
      expect.stringContaining(
        "A live run of a flag also takes --flag, --environment and, while proof-provenance is on, --path.",
      ),
    );
  });
});
