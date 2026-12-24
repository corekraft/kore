import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CliDeps, FileSystem } from "../runtime/index.js";
import { readPlans } from "../plan/index.js";
import { hookCommand } from "./io.js";
import {
  launchPromptExclusionOn,
  lastRetrospective,
  markerInstant,
  MarkerError,
  recordScanFigures,
  scan,
} from "./retro-scan.js";
import { agentSection, sessionRoles, skillNames } from "./retro-agents.js";
import {
  defaultDirs,
  indexTranscripts,
  transcriptSource,
} from "./retro-transcripts.js";
import { EXTRA, SCANNED } from "./retro-scan-support.js";
import { auditRules, auditWindow } from "./retro-audit.js";
import "./retro-hook.js";

vi.mock("../runtime/index.js", () => ({
  CommandError: class extends Error {},
  mainRoot: () => Promise.resolve(undefined),
}));
vi.mock("./io.js", () => ({ hookCommand: vi.fn() }));
vi.mock("./retro-audit.js", () => ({
  auditRules: vi.fn(),
  auditWindow: vi.fn(),
}));
vi.mock("./retro-transcript.js", () => ({ parseTranscript: vi.fn() }));
vi.mock("./retro-session.js", () => ({ SessionAnalysis: vi.fn() }));
vi.mock("../plan/index.js", () => ({ readPlans: vi.fn() }));
vi.mock("./retro-transcripts.js", () => ({
  defaultDirs: vi.fn(),
  indexTranscripts: vi.fn(),
  transcriptSecrets: vi.fn(async () => undefined),
  transcriptSource: vi.fn(),
}));
vi.mock("./retro-agents.js", () => ({
  agentSection: vi.fn(),
  sessionRoles: vi.fn(),
  skillNames: vi.fn(),
}));
vi.mock("./retro-scan.js", () => ({
  launchPromptExclusionOn: vi.fn(),
  lastRetrospective: vi.fn(),
  MarkerError: class extends Error {},
  markerInstant: vi.fn(),
  recordScanFigures: vi.fn(),
  scan: vi.fn(),
}));

const WINDOW = [
  {
    rule: "factory-budget",
    warnings: 1,
    heeded: 1,
    overridden: 0,
    unresolved: 0,
  },
];

type Handler = Parameters<typeof hookCommand>[2];

const registration = vi.mocked(hookCommand).mock.calls[0];

function registeredHandler(): Handler {
  if (registration === undefined) {
    throw new Error("the retro-scan hook was never registered");
  }
  return registration[2];
}
const handler = registeredHandler();

const USAGE =
  "Usage: harness hook retro-scan [--dir <transcripts>] [--since YYYY-MM-DD|YYYY-MM-DDTHH:MM:SSZ] [--evidence]\n--since keeps sessions active at or after local midnight of that date, or at or after that UTC instant, like the session-start count.\n--evidence adds guardEvidence (the session, transcript line and excerpt of each guard block) and overriddenEvidence (the same, with the command excerpt and the unquoted glob the guard named, for each overridden audit warning), capped per rule. The default report leaves them out. The report also counts bareCommands: the bare gh comments and bare pane sends (send-text, send-keys) each role session made with Bash, per session and per role, the role read from the ledger's launch of its name. The main session, whose first message is no spawn brief, is left out. The report also has mainSession: the main session's foreground poll minutes, pane-result reads, and signed and raw sends. With the main-session-figures flag on in the local overlay, a scan of the repository's own transcripts (not --dir) records one retro.main-session ledger event. The report also lists the agents with no launch in the ledger or in-process Agent call (agents; pane launches under launched, in-process Agent calls counted per agent under inProcess) and a ready command for each finding (proposals): an idea for an unused skill or agent, needing 14 days of ledger or 100 sessions (retro in .claude/harness.json sets each), and a guardrail request for a promotable audit rule. The scan runs none of them. With secret-output-check on in the local overlay, the report also has secrets (the file, line and detector of each secret the scan flags, never its value; the action is to remove the value from the file, and to rotate it if it is live) and secretFaults (each transcript whose secret scan failed: its findings are missing, and the session still counts, except that a transcript that could not be read leaves its session out of the counts, figures and list; each entry names the action to take). A transcript in secrets or secretFaults that the scan read keeps its counts, but its guard and override excerpts, globs and failure errors read as a note. With the flag off, the report has neither field.";
const NO_SKILLS = "No skills/ directory found; skills.unused will be empty.\n";

const notFound = () =>
  Promise.reject(Object.assign(new Error("ENOENT"), { code: "ENOENT" }));

function fakeFs() {
  return {
    readdir: vi.fn<FileSystem["readdir"]>(() => notFound()),
    isDirectory: vi.fn<FileSystem["isDirectory"]>(() => Promise.resolve(false)),
    exists: vi.fn<FileSystem["exists"]>(() => Promise.resolve(false)),
    readFile: vi.fn<FileSystem["readFile"]>((path) =>
      path.endsWith("harness.json") ? notFound() : Promise.resolve(""),
    ),
  };
}

function port(fake: ReturnType<typeof fakeFs>): FileSystem {
  const used: Pick<
    FileSystem,
    "readdir" | "isDirectory" | "exists" | "readFile"
  > = fake;
  return used as FileSystem;
}

function depsOf(fs: FileSystem): CliDeps {
  const used: Pick<CliDeps, "root" | "fs" | "env"> = {
    root: () => Promise.resolve("/repo"),
    fs,
    env: { HOME: "/home" },
  };
  return used as CliDeps;
}

function run(options: Record<string, string | boolean> = {}, fs = fakeFs()) {
  return handler({
    deps: depsOf(port(fs)),
    payload: undefined,
    options,
    operand: undefined,
  });
}

const FILE = {
  id: "s",
  path: "/t/s.jsonl",
  chars: 0,
  first: null,
  last: null,
};
const SOURCE = {
  id: "s",
  first: null,
  last: null,
  read: async () => ({ id: "s", events: [], skipped: 0 }),
};

beforeEach(() => {
  vi.mocked(markerInstant).mockReturnValue(0);
  vi.mocked(defaultDirs).mockResolvedValue(["/t"]);
  vi.mocked(indexTranscripts).mockResolvedValue([FILE]);
  vi.mocked(transcriptSource).mockReturnValue(SOURCE);
  vi.mocked(readPlans).mockResolvedValue({});
  vi.mocked(lastRetrospective).mockReturnValue("2026-11-12");
  vi.mocked(auditRules).mockResolvedValue(["bare-glob"]);
  vi.mocked(auditWindow).mockResolvedValue(WINDOW);
  vi.mocked(scan).mockResolvedValue(SCANNED);
  vi.mocked(skillNames).mockResolvedValue(undefined);
  vi.mocked(agentSection).mockResolvedValue(EXTRA);
  vi.mocked(sessionRoles).mockResolvedValue({});
  vi.mocked(recordScanFigures).mockResolvedValue(false);
  vi.mocked(launchPromptExclusionOn).mockResolvedValue(false);
});

describe("retro-scan command: the launch-prompt exclusion flag", () => {
  it("passes the local overlay's retro-launch-prompt-exclusion value on to the scan", async () => {
    vi.mocked(launchPromptExclusionOn).mockResolvedValue(true);
    await run();
    expect(vi.mocked(launchPromptExclusionOn)).toHaveBeenCalledWith(
      expect.anything(),
      "/repo",
    );
    expect(vi.mocked(scan)).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ launchPromptExclusion: true }),
    );
  });
});

describe("retro-scan command: the main session's figures (#940)", () => {
  it("records the repository's own scan, with its since and the figures it counted", async () => {
    await run();
    expect(vi.mocked(recordScanFigures)).toHaveBeenCalledWith(
      expect.anything(),
      "/repo",
      "2026-11-12",
      SCANNED.mainSession,
    );
  });

  it("does not record a scan of a --dir folder, which is not the repository's window", async () => {
    await run({ dir: "/t" });
    expect(vi.mocked(recordScanFigures)).not.toHaveBeenCalled();
  });

  it("keeps the figures in the report whether or not the ledger recorded them", async () => {
    vi.mocked(recordScanFigures).mockResolvedValue(false);
    const result = await run();
    expect(JSON.parse(result?.stdout ?? "{}").mainSession).toEqual(
      SCANNED.mainSession,
    );
  });
});

describe("retro-scan command: registration and input", () => {
  it("is registered under the name the host runs it by", () => {
    expect(registration?.[0]).toBe("retro-scan");
  });

  it("refuses a --since that is neither a date nor an instant, with the usage", async () => {
    vi.mocked(markerInstant).mockReturnValue(Number.NaN);
    expect(await run({ since: "yesterday" })).toEqual({
      code: 2,
      stderr: `${USAGE}\n`,
    });
    expect(vi.mocked(scan)).not.toHaveBeenCalled();
  });
});

describe("retro-scan command: transcripts", () => {
  it("reports that no transcripts were found for the repository, with the usage", async () => {
    vi.mocked(indexTranscripts).mockResolvedValue([]);
    expect(await run()).toEqual({
      code: 2,
      stderr: `No transcripts found for this repository or its worktrees. Pass --dir <transcripts>.\n${USAGE}\n`,
    });
  });

  it("names the directories it could not read", async () => {
    vi.mocked(indexTranscripts).mockRejectedValue(new Error("EACCES"));
    expect(await run({ dir: "/t" })).toEqual({
      code: 2,
      stderr: `Cannot read transcripts in /t. Pass --dir <transcripts>.\n${USAGE}\n`,
    });
  });

  it("reads the given --dir, and looks for neither the repository's sessions nor its plans", async () => {
    const fs = fakeFs();
    await run({ dir: "/t" }, fs);
    expect(vi.mocked(indexTranscripts)).toHaveBeenCalledWith(port(fs), ["/t"]);
    expect(vi.mocked(defaultDirs)).not.toHaveBeenCalled();
    expect(vi.mocked(readPlans)).not.toHaveBeenCalled();
  });
});

describe("retro-scan command: its memory", () => {
  it("reports the process's peak resident memory in MiB, so a scan's footprint is on record", async () => {
    const result = await run();
    expect(JSON.parse(result?.stdout ?? "{}").peakRssMb).toBeGreaterThan(0);
  });
});

describe("retro-scan command: the roles of bare sends", () => {
  it("hands the scan the session roles the ledger names, read before the transcripts are scanned", async () => {
    vi.mocked(sessionRoles).mockResolvedValue({ w1: "writer" });
    await run();
    expect(vi.mocked(sessionRoles)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(scan).mock.calls[0]?.[1]).toMatchObject({
      roles: { w1: "writer" },
    });
  });
});

describe("retro-scan command: the window", () => {
  it("takes the window from the latest Last retrospective: marker, and prints the report", async () => {
    vi.spyOn(process, "resourceUsage").mockReturnValueOnce({
      maxRSS: 102_400,
    } as NodeJS.ResourceUsage);
    const result = await run();
    expect(vi.mocked(scan)).toHaveBeenCalledWith([SOURCE], {
      since: "2026-11-12",
      knownSkills: [],
      auditRules: ["bare-glob"],
      evidence: false,
      ledgerAudits: WINDOW,
      roles: {},
      launchPromptExclusion: false,
    });
    expect(result).toEqual({
      stdout: `${JSON.stringify({ since: "2026-11-12", ...SCANNED, ...EXTRA, peakRssMb: 100 }, null, 2)}\n`,
      stderr: NO_SKILLS,
    });
  });

  it("scans every session, with a note, when no marker exists", async () => {
    vi.mocked(lastRetrospective).mockReturnValue(null);
    const result = await run();
    expect(vi.mocked(scan).mock.calls[0]?.[1]?.since).toBeUndefined();
    expect(result.stderr).toBe(
      `${NO_SKILLS}No \`Last retrospective:\` date found; scanning all sessions. Pass --since to narrow.\n`,
    );
  });

  it("uses the --since date over any marker in the plans", async () => {
    await run({ since: "2026-11-01" });
    expect(vi.mocked(lastRetrospective)).not.toHaveBeenCalled();
    expect(vi.mocked(scan).mock.calls[0]?.[1]?.since).toBe("2026-11-01");
  });

  it("fails the scan by name for a malformed marker, instead of failing open", async () => {
    vi.mocked(lastRetrospective).mockImplementation(() => {
      throw new MarkerError("infra/plans/3.md:2: bad");
    });
    expect(await run()).toEqual({
      code: 2,
      stderr: "infra/plans/3.md:2: bad\n",
    });
  });

  it("rethrows a plan read fault it does not expect", async () => {
    vi.mocked(readPlans).mockRejectedValue(new Error("boom"));
    await expect(run()).rejects.toThrow(new Error("boom"));
  });
});

describe("retro-scan command: skills, audit rules and evidence", () => {
  it("passes the skills that hold a SKILL.md, and the audit-mode rules", async () => {
    vi.mocked(skillNames).mockResolvedValue(["tdd"]);
    const result = await run({ dir: "/t" });
    expect(vi.mocked(scan).mock.calls[0]?.[1]).toEqual({
      since: undefined,
      knownSkills: ["tdd"],
      auditRules: ["bare-glob"],
      evidence: false,
      ledgerAudits: WINDOW,
      roles: {},
      launchPromptExclusion: false,
    });
    expect(result.stderr).toBe("");
  });

  it("adds the agents and proposals sections for the scan's findings and window", async () => {
    await run();
    expect(vi.mocked(agentSection).mock.calls[0]?.[1]).toBe("/repo");
    expect(vi.mocked(agentSection).mock.calls[0]?.[2]).toBe("2026-11-12");
    expect(vi.mocked(agentSection).mock.calls[0]?.[3]).toBe(SCANNED);
  });

  it("passes the evidence flag through to the scan", async () => {
    await run({ dir: "/t", evidence: true });
    expect(vi.mocked(scan).mock.calls[0]?.[1]?.evidence).toBe(true);
  });
});
