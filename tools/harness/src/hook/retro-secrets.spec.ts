import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FileSystem, Runner } from "../runtime/index.js";
import type { SessionSource } from "./retro-scan.js";
import { scan } from "./retro-scan.js";
import { localFlagOn } from "./guard-local-flag.js";
import { transcriptSecrets } from "./retro-secrets.js";
import { add, at, sourcesOf, wireSessions } from "./retro-scan-support.js";

vi.mock("./guard-local-flag.js", () => ({ localFlagOn: vi.fn() }));
vi.mock("./retro-transcript.js", () => ({ parseTranscript: vi.fn() }));
vi.mock("./retro-session.js", () => ({ SessionAnalysis: vi.fn() }));

const PLANTED = ["ghp", "Qx7Lm2Pz9Rt4Vb8Nc1Dk6Hj3Wf5Ys0Ga2Ue9Iw"].join("_");

const ALPHA = "/transcripts/alpha.jsonl";
const BRAVO = "/transcripts/bravo.jsonl";

const texts: Record<string, string> = {
  [ALPHA]: '{"type":"user"}\n{"token":"' + PLANTED + '"}\n',
  [BRAVO]: '{"type":"user"}\n{"type":"assistant"}\n',
};

const paths = new Map([
  ["alpha", ALPHA],
  ["bravo", BRAVO],
]);

const fs = {
  readFile: vi.fn(async (path: string) => texts[path] ?? ""),
} as unknown as FileSystem & { readFile: ReturnType<typeof vi.fn> };

const runner = {
  run: vi.fn(async (_command: string, _args: readonly string[], options) => {
    const found = (options?.input ?? "").includes(PLANTED);
    return {
      code: found ? 183 : 0,
      stdout: found
        ? `${JSON.stringify({ DetectorName: "GitHub", Raw: PLANTED })}\n`
        : "",
      stderr: "",
    };
  }),
} as unknown as Runner & { run: ReturnType<typeof vi.fn> };

const sourceOf = (id: string): SessionSource => ({
  id,
  first: null,
  last: null,
  read: vi.fn(async () => ({ id, events: [], skipped: 0 })),
});

beforeEach(() => {
  vi.clearAllMocks();
  wireSessions();
});

describe("transcriptSecrets: when the scan runs", () => {
  it("gives no secret scan while secret-output-check is off in the local overlay, and starts no scanner", async () => {
    vi.mocked(localFlagOn).mockResolvedValueOnce(false);

    const secrets = await transcriptSecrets(fs, runner, "/repo", paths);

    expect(secrets).toBeUndefined();
    expect(runner.run).not.toHaveBeenCalled();
  });
});

describe("transcriptSecrets: the scan of each transcript the retro reads", () => {
  it("runs the scanner once on each transcript's own text, so one process starts per transcript read", async () => {
    vi.mocked(localFlagOn).mockResolvedValueOnce(true);
    const secrets = await transcriptSecrets(fs, runner, "/repo", paths);
    const [alpha, bravo] =
      secrets?.wrap([sourceOf("alpha"), sourceOf("bravo")]) ?? [];

    await alpha?.read();
    await bravo?.read();

    expect(runner.run).toHaveBeenCalledTimes(2);
    expect(runner.run.mock.calls[0]?.[2]?.input).toBe(texts[ALPHA]);
    expect(runner.run.mock.calls[1]?.[2]?.input).toBe(texts[BRAVO]);
  });

  it("names the file and the line of each finding, and holds no value", async () => {
    vi.mocked(localFlagOn).mockResolvedValueOnce(true);
    const secrets = await transcriptSecrets(fs, runner, "/repo", paths);
    const [alpha] = secrets?.wrap([sourceOf("alpha")]) ?? [];

    await alpha?.read();

    expect(secrets?.findings).toEqual([
      { file: ALPHA, line: 2, detector: "GitHub" },
    ]);
    expect(JSON.stringify(secrets?.findings)).not.toContain(PLANTED);
  });

  it("gives no finding for a transcript with no secret value", async () => {
    vi.mocked(localFlagOn).mockResolvedValueOnce(true);
    const secrets = await transcriptSecrets(fs, runner, "/repo", paths);
    const [bravo] = secrets?.wrap([sourceOf("bravo")]) ?? [];

    await bravo?.read();

    expect(secrets?.findings).toEqual([]);
  });

  it("refuses a session with no transcript file, and names the session", async () => {
    vi.mocked(localFlagOn).mockResolvedValueOnce(true);
    const secrets = await transcriptSecrets(fs, runner, "/repo", paths);
    const [charlie] = secrets?.wrap([sourceOf("charlie")]) ?? [];

    await expect(charlie?.read()).rejects.toThrow(
      "No transcript file for session charlie, so its secret scan cannot read it. Pass --dir <transcripts> to name the folder that holds it, then rerun.",
    );
  });

  it("scans only the transcripts the window keeps, because scan reads only those", async () => {
    vi.mocked(localFlagOn).mockResolvedValueOnce(true);
    add("alpha", {}, [at("08:00:00"), at("08:05:00")]);
    add("bravo");
    const secrets = await transcriptSecrets(fs, runner, "/repo", paths);

    await scan(secrets?.wrap(sourcesOf(["alpha", "bravo"])) ?? [], {
      since: "2026-11-03T09:00:00Z",
    });

    expect(fs.readFile).toHaveBeenCalledTimes(1);
    expect(fs.readFile).toHaveBeenCalledWith(BRAVO);
  });
});
