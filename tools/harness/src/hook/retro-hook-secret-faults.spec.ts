import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CliDeps, FileSystem } from "../runtime/index.js";
import { readPlans } from "../plan/index.js";
import { hookCommand } from "./io.js";
import {
  launchPromptExclusionOn,
  lastRetrospective,
  markerInstant,
  recordScanFigures,
  scan,
} from "./retro-scan.js";
import { agentSection, sessionRoles, skillNames } from "./retro-agents.js";
import {
  defaultDirs,
  indexTranscripts,
  transcriptSecrets,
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

type Handler = Parameters<typeof hookCommand>[2];

const registration = vi.mocked(hookCommand).mock.calls[0];

function registeredHandler(): Handler {
  if (registration === undefined) {
    throw new Error("the retro-scan hook was never registered");
  }
  return registration[2];
}
const handler = registeredHandler();

const notFound = () =>
  Promise.reject(Object.assign(new Error("ENOENT"), { code: "ENOENT" }));

function fakeFs(): FileSystem {
  const used: Pick<
    FileSystem,
    "readdir" | "isDirectory" | "exists" | "readFile"
  > = {
    readdir: vi.fn<FileSystem["readdir"]>(() => notFound()),
    isDirectory: vi.fn<FileSystem["isDirectory"]>(() => Promise.resolve(false)),
    exists: vi.fn<FileSystem["exists"]>(() => Promise.resolve(false)),
    readFile: vi.fn<FileSystem["readFile"]>((path) =>
      path.endsWith("harness.json") ? notFound() : Promise.resolve(""),
    ),
  };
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

function run(options: Record<string, string | boolean>) {
  return handler({
    deps: depsOf(fakeFs()),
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
  vi.mocked(auditWindow).mockResolvedValue([]);
  vi.mocked(scan).mockResolvedValue(SCANNED);
  vi.mocked(skillNames).mockResolvedValue(undefined);
  vi.mocked(agentSection).mockResolvedValue(EXTRA);
  vi.mocked(sessionRoles).mockResolvedValue({});
  vi.mocked(recordScanFigures).mockResolvedValue(false);
  vi.mocked(launchPromptExclusionOn).mockResolvedValue(false);
  vi.mocked(transcriptSecrets).mockResolvedValue(undefined);
});

describe("retro-scan command: a failed secret scan", () => {
  it("reports the fault in secretFaults, and keeps the session counted", async () => {
    const fault =
      "The secret scan of session s failed, so its findings are missing and the session is still counted. scanner exited 2";
    vi.mocked(transcriptSecrets).mockResolvedValue({
      findings: [],
      faults: [fault],
      withheld: new Set(["s"]),
      wrap: (sources) => [...sources],
    });
    const result = await run({ dir: "/t" });
    expect(JSON.parse(result.stdout ?? "").secretFaults).toEqual([fault]);
    expect(vi.mocked(scan)).toHaveBeenCalledWith([SOURCE], expect.anything());
  });

  it("hands the withheld sessions to the scan, so their excerpts and error text stay out", async () => {
    vi.mocked(transcriptSecrets).mockResolvedValue({
      findings: [],
      faults: ["a fault"],
      withheld: new Set(["s"]),
      wrap: (sources) => [...sources],
    });
    await run({ dir: "/t" });
    expect(vi.mocked(scan)).toHaveBeenCalledWith(
      [SOURCE],
      expect.objectContaining({ withheld: new Set(["s"]) }),
    );
  });
});
