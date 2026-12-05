import { beforeEach, describe, expect, it, vi } from "vitest";
import { scan } from "./retro-scan.js";
import { SessionAnalysis } from "./retro-session.js";
import {
  add,
  analysisOf,
  at,
  sourcesOf,
  wireSessions,
} from "./retro-scan-support.js";
import { parseTranscript } from "./retro-transcript.js";

vi.mock("./retro-transcript.js", () => ({
  parseTranscript: vi.fn(),
}));
vi.mock("./retro-session.js", () => ({ SessionAnalysis: vi.fn() }));
vi.mock("./retro-marker.js", () => ({
  windowStart: vi.fn((since?: string) =>
    since === undefined ? 0 : Date.parse(since),
  ),
}));
vi.mock("./retro-bare.js", () => ({
  BareTally: vi.fn(function () {
    return {
      add: vi.fn(),
      report: vi.fn(() => ({ perSession: {}, perRole: {} })),
    };
  }),
}));
vi.mock("./retro-main-tally.js", () => ({
  MainSessionTally: vi.fn(function () {
    return {
      add: vi.fn(),
      report: vi.fn(() => ({
        sessions: 0,
        pollMinutes: 0,
        paneReads: 0,
        signedSends: 0,
        rawSends: 0,
      })),
    };
  }),
}));
vi.mock("./retro-locations.js", () => ({
  RuleLocations: vi.fn(function () {
    return { add: vi.fn(), sorted: vi.fn(() => ({})) };
  }),
}));
vi.mock("../guardrail/index.js", () => ({
  classifyAudit: vi.fn(() => "insufficient-evidence"),
}));

beforeEach(wireSessions);

describe("scan: how it reads the sessions it keeps", () => {
  it("reads only the sessions in the window, in order of their first stamp, and tallies each before it reads the next", async () => {
    add("a", {}, [at("10:00:00"), at("10:05:00")]);
    add("b", {}, [at("09:00:00"), at("10:30:00")]);
    add("c", {}, ["2026-11-02T08:00:00.000Z", "2026-11-02T09:00:00.000Z"]);
    const steps: string[] = [];
    const sources = sourcesOf(["a", "b", "c"]).map((source) => ({
      ...source,
      read: async () => {
        steps.push(`read ${source.id}`);
        return parseTranscript(source.id, "");
      },
    }));
    vi.mocked(SessionAnalysis).mockImplementation(function (session) {
      steps.push(`tally ${session.id}`);
      return analysisOf();
    });
    await scan(sources, { since: "2026-11-03T10:00:00Z" });
    expect(steps).toEqual(["read b", "tally b", "read a", "tally a"]);
  });
});
