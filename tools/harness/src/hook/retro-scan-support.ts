import { vi } from "vitest";
import type { SessionSource, scan } from "./retro-scan.js";
import { parseTranscript } from "./retro-transcript.js";

import { SessionAnalysis, type Warning } from "./retro-session.js";

export type Visible = Pick<
  SessionAnalysis,
  | "guards"
  | "failures"
  | "skills"
  | "slashCommands"
  | "subagents"
  | "phrases"
  | "warnings"
  | "guardBlocks"
  | "outcome"
  | "sessionName"
  | "bare"
  | "main"
>;

export function analysisOf(parts: Partial<Visible> = {}): SessionAnalysis {
  const visible: Visible = {
    guards: {},
    failures: [],
    skills: new Set(),
    slashCommands: [],
    subagents: [],
    phrases: [],
    warnings: [],
    guardBlocks: [],
    outcome: () => "heeded",
    sessionName: undefined,
    bare: { gh: 0, herdr: 0 },
    main: { pollMs: 0, reads: 0, signed: 0, raw: 0 },
    ...parts,
  };
  return visible as SessionAnalysis;
}

export const warning = (rule: string, line: number, glob = ""): Warning => ({
  rule,
  toolUseId: `t${line}`,
  line,
  excerpt: `ls ${line}`,
  glob,
});

export const at = (time: string) => `2026-11-03T${time}.000Z`;

export const sessions = new Map<
  string,
  { analysis: Partial<Visible>; first: string; last: string; skipped: number }
>();

export function add(
  id: string,
  analysis: Partial<Visible> = {},
  [first, last] = [at("10:00:00"), at("10:05:00")],
  skipped = 0,
) {
  sessions.set(id, { analysis, first, last, skipped });
}

export function wireSessions(): void {
  sessions.clear();
  vi.mocked(parseTranscript).mockImplementation((id) => ({
    id,
    events: [],
    skipped: sessions.get(id)?.skipped ?? 0,
  }));
  vi.mocked(SessionAnalysis).mockImplementation(function (session) {
    return analysisOf(sessions.get(session.id)?.analysis);
  });
}

export const SCANNED: Awaited<ReturnType<typeof scan>> = {
  sessions: { count: 0, first: null, last: null, list: [] },
  skippedLines: 0,
  guards: {},
  failures: [],
  skills: { perSession: {}, unused: [] },
  subagents: {},
  bareCommands: { perSession: {}, perRole: {} },
  mainSession: {
    sessions: 0,
    pollMinutes: 0,
    paneReads: 0,
    signedSends: 0,
    rawSends: 0,
  },
  corrections: [],
  rules: { promotable: [], audit: [] },
};

export const EXTRA = {
  agents: {
    known: ["refiner"],
    launched: [],
    inProcess: {},
    unused: ["refiner"],
  },
  proposals: {
    history: {
      minDays: 14,
      minSessions: 100,
      days: 3,
      sessions: 0,
      sufficient: false,
    },
    items: [],
  },
};

export function sourcesOf(ids: string[]): SessionSource[] {
  return ids.map((id) => ({
    id,
    first: sessions.get(id)?.first ?? null,
    last: sessions.get(id)?.last ?? null,
    read: async () => parseTranscript(id, ""),
  }));
}
