import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FileSystem, Runner } from "../runtime/index.js";
import { localFlagOn } from "./guard-local-flag.js";
import { scan } from "./retro-scan.js";
import type { SessionSource } from "./retro-scan.js";
import { transcriptSecrets } from "./retro-secrets.js";
import { add, at, sourcesOf, wireSessions } from "./retro-scan-support.js";

vi.mock("./retro-transcript.js", () => ({ parseTranscript: vi.fn() }));
vi.mock("./retro-session.js", () => ({ SessionAnalysis: vi.fn() }));
vi.mock("./guard-local-flag.js", () => ({ localFlagOn: vi.fn() }));
vi.mock("../evidence/index.js", () => ({
  secretLines: vi.fn(async () => []),
  SecretScanError: class extends Error {},
}));

const gone: SessionSource = {
  id: "gone",
  first: at("10:00:00"),
  last: at("10:05:00"),
  read: async () => ({ id: "gone", events: [], skipped: 0, unavailable: true }),
};

beforeEach(() => {
  wireSessions();
  add("ok");
});

describe("scan: a session whose transcript could not be read", () => {
  it("is left out of the count and the list, and the other sessions' counts do not change", async () => {
    const alone = await scan(sourcesOf(["ok"]));
    const withGone = await scan([...sourcesOf(["ok"]), gone]);
    expect(withGone.sessions).toEqual(alone.sessions);
    expect(withGone.sessions.count).toBe(1);
    expect(withGone.guards).toEqual(alone.guards);
  });
});

describe("the secret scan and the scan together", () => {
  const MISSING = "/t/missing.jsonl";

  const missing = (): SessionSource => ({
    id: "missing",
    first: at("10:00:00"),
    last: at("10:05:00"),
    read: async () => {
      throw Object.assign(new Error("ENOENT: no such file"), {
        code: "ENOENT",
      });
    },
  });

  it("returns the report with the fault, and its other counts match a run without the session", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(true);
    const fs = {
      readFile: vi.fn(async (path: string) => {
        if (path === MISSING) {
          throw Object.assign(new Error("ENOENT: no such file"), {
            code: "ENOENT",
          });
        }
        return "";
      }),
    } as unknown as FileSystem;
    const paths = new Map([
      ["ok", "/t/ok.jsonl"],
      ["missing", MISSING],
    ]);
    const secrets = await transcriptSecrets(fs, {} as Runner, "/repo", paths);
    const report = await scan(
      secrets?.wrap([...sourcesOf(["ok"]), missing()]) ?? [],
    );
    const alone = await scan(secrets?.wrap(sourcesOf(["ok"])) ?? []);

    expect(report).toBeDefined();
    expect(report.sessions).toEqual(alone.sessions);
    expect(report.sessions.count).toBe(1);
    expect(report.guards).toEqual(alone.guards);
    expect(secrets?.faults).toEqual([
      expect.stringContaining(
        "The findings and the figures of session missing are missing",
      ),
    ]);
  });
});
