import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FileSystem, Runner } from "../runtime/index.js";
import type { SessionSource } from "./retro-scan.js";
import { localFlagOn } from "./guard-local-flag.js";
import { transcriptSecrets } from "./retro-secrets.js";
import { wireSessions } from "./retro-scan-support.js";

const { secretLines, SecretScanError } = vi.hoisted(() => {
  class ScanFailure extends Error {}
  return { secretLines: vi.fn(), SecretScanError: ScanFailure };
});

vi.mock("../evidence/index.js", () => ({ secretLines, SecretScanError }));
vi.mock("./guard-local-flag.js", () => ({ localFlagOn: vi.fn() }));
vi.mock("./retro-transcript.js", () => ({ parseTranscript: vi.fn() }));
vi.mock("./retro-session.js", () => ({ SessionAnalysis: vi.fn() }));

const ALPHA = "/transcripts/alpha.jsonl";
const BRAVO = "/transcripts/bravo.jsonl";
const ROOT = "/repo";

const texts: Record<string, string> = {
  [ALPHA]: '{"type":"user"}\n{"token":"planted"}\n',
  [BRAVO]: '{"type":"user"}\n{"type":"assistant"}\n',
};

const paths = new Map([
  ["alpha", ALPHA],
  ["bravo", BRAVO],
]);

const fs = {
  readFile: vi.fn(async (path: string) => texts[path] ?? ""),
} as unknown as FileSystem & { readFile: ReturnType<typeof vi.fn> };

const runner = {} as Runner;

const readerOf = (id: string) =>
  vi.fn(async () => ({ id, events: [], skipped: 0 }));

const sourceOf = (id: string, read = readerOf(id)): SessionSource => ({
  id,
  first: null,
  last: null,
  read,
});

beforeEach(() => {
  vi.clearAllMocks();
  wireSessions();
  secretLines.mockImplementation(async (file: string, text: string) =>
    text.includes("planted") ? [{ file, line: 2, detector: "GitHub" }] : [],
  );
});

describe("transcriptSecrets: when the scan runs", () => {
  it("gives no secret scan while secret-output-check is off in the local overlay, and starts no scanner", async () => {
    vi.mocked(localFlagOn).mockResolvedValueOnce(false);

    const secrets = await transcriptSecrets(fs, runner, ROOT, paths);

    expect(secrets).toBeUndefined();
    expect(secretLines).not.toHaveBeenCalled();
  });
});

describe("transcriptSecrets: the scan of each transcript the retro reads", () => {
  it("runs the scanner once on each transcript's own text, so one process starts per transcript read", async () => {
    vi.mocked(localFlagOn).mockResolvedValueOnce(true);
    const secrets = await transcriptSecrets(fs, runner, ROOT, paths);
    const [alpha, bravo] =
      secrets?.wrap([sourceOf("alpha"), sourceOf("bravo")]) ?? [];

    await alpha?.read();
    await bravo?.read();

    expect(secretLines).toHaveBeenCalledTimes(2);
    expect(secretLines).toHaveBeenNthCalledWith(
      1,
      ALPHA,
      texts[ALPHA],
      runner,
      ROOT,
    );
    expect(secretLines).toHaveBeenNthCalledWith(
      2,
      BRAVO,
      texts[BRAVO],
      runner,
      ROOT,
    );
  });

  it("collects the file and line of each finding the scanner gives", async () => {
    vi.mocked(localFlagOn).mockResolvedValueOnce(true);
    const secrets = await transcriptSecrets(fs, runner, ROOT, paths);
    const [alpha] = secrets?.wrap([sourceOf("alpha")]) ?? [];

    await alpha?.read();

    expect(secrets?.findings).toEqual([
      { file: ALPHA, line: 2, detector: "GitHub" },
    ]);
  });

  it("gives no finding for a transcript the scanner finds clean", async () => {
    vi.mocked(localFlagOn).mockResolvedValueOnce(true);
    const secrets = await transcriptSecrets(fs, runner, ROOT, paths);
    const [bravo] = secrets?.wrap([sourceOf("bravo")]) ?? [];

    await bravo?.read();

    expect(secrets?.findings).toEqual([]);
    expect(secrets?.faults).toEqual([]);
  });
});

describe("transcriptSecrets: faults and the window", () => {
  it("names a session with no transcript file as a fault, and still reads the session", async () => {
    vi.mocked(localFlagOn).mockResolvedValueOnce(true);
    const secrets = await transcriptSecrets(fs, runner, ROOT, paths);
    const charlieRead = readerOf("charlie");
    const charlie = sourceOf("charlie", charlieRead);
    const [wrapped] = secrets?.wrap([charlie]) ?? [];

    const transcript = await wrapped?.read();

    expect(transcript).toEqual({ id: "charlie", events: [], skipped: 0 });
    expect(charlieRead).toHaveBeenCalledTimes(1);
    expect(secrets?.faults).toEqual([
      expect.stringContaining("No transcript file for session charlie"),
    ]);
  });

  it("keeps the report going when the scanner fails on one transcript: it names the session and the cause, and still scans the next", async () => {
    vi.mocked(localFlagOn).mockResolvedValueOnce(true);
    secretLines.mockRejectedValueOnce(
      new SecretScanError("trufflehog is not installed"),
    );
    const secrets = await transcriptSecrets(fs, runner, ROOT, paths);
    const [alpha, bravo] =
      secrets?.wrap([sourceOf("alpha"), sourceOf("bravo")]) ?? [];

    await expect(alpha?.read()).resolves.toMatchObject({ id: "alpha" });
    await bravo?.read();

    expect(secrets?.faults).toEqual([
      expect.stringContaining("session alpha failed"),
    ]);
    expect(secrets?.faults[0]).toContain("trufflehog is not installed");
    expect(secretLines).toHaveBeenCalledTimes(2);
  });

  it("rethrows an error that is not an expected scan failure, so a bug is not reported as a fault", async () => {
    vi.mocked(localFlagOn).mockResolvedValueOnce(true);
    secretLines.mockRejectedValueOnce(new TypeError("a bug in the scan"));
    const secrets = await transcriptSecrets(fs, runner, ROOT, paths);
    const [alpha] = secrets?.wrap([sourceOf("alpha")]) ?? [];

    await expect(alpha?.read()).rejects.toThrow("a bug in the scan");
    expect(secrets?.faults).toEqual([]);
  });
});

describe("transcriptSecrets: a transcript that cannot be read", () => {
  it("names a transcript that cannot be read, with the fix to make", async () => {
    vi.mocked(localFlagOn).mockResolvedValueOnce(true);
    fs.readFile.mockRejectedValueOnce(
      Object.assign(new Error("EACCES: permission denied"), { code: "EACCES" }),
    );
    const secrets = await transcriptSecrets(fs, runner, ROOT, paths);
    const [alpha] = secrets?.wrap([sourceOf("alpha")]) ?? [];

    await expect(alpha?.read()).resolves.toMatchObject({ id: "alpha" });
    expect(secrets?.faults).toEqual([
      expect.stringContaining(
        `Make ${ALPHA} readable, then rerun harness hook retro-scan. Cause: EACCES`,
      ),
    ]);
  });

  it("names a transcript the index lists but that is gone, with the fix to rerun the scan", async () => {
    vi.mocked(localFlagOn).mockResolvedValueOnce(true);
    fs.readFile.mockRejectedValueOnce(
      Object.assign(new Error("ENOENT: no such file"), { code: "ENOENT" }),
    );
    const secrets = await transcriptSecrets(fs, runner, ROOT, paths);
    const [alpha] = secrets?.wrap([sourceOf("alpha")]) ?? [];

    await expect(alpha?.read()).resolves.toMatchObject({ id: "alpha" });
    expect(secrets?.faults).toEqual([
      expect.stringContaining(
        `The transcript ${ALPHA} was listed but is gone. Rerun harness hook retro-scan, which lists the transcripts again.`,
      ),
    ]);
  });
  it.each(["EACCES", "ENOENT"])(
    "returns an empty transcript for a %s read failure, and never reads the session again",
    async (code) => {
      vi.mocked(localFlagOn).mockResolvedValueOnce(true);
      fs.readFile.mockRejectedValueOnce(
        Object.assign(new Error(code), { code }),
      );
      const reader = vi.fn(async () => {
        throw Object.assign(new Error(code), { code });
      });
      const secrets = await transcriptSecrets(fs, runner, ROOT, paths);
      const [alpha] = secrets?.wrap([sourceOf("alpha", reader)]) ?? [];

      await expect(alpha?.read()).resolves.toEqual({
        id: "alpha",
        events: [],
        skipped: 0,
        unavailable: true,
      });
      expect(reader).not.toHaveBeenCalled();
      expect(secrets?.faults).toEqual([
        expect.stringContaining(
          "The findings and the figures of session alpha are missing, and the session is left out of the counts",
        ),
      ]);
      expect(secrets?.faults.join("")).not.toContain("still counted");
    },
  );
});

describe("transcriptSecrets: a transcript too large to read, and an unknown failure", () => {
  it("names a transcript too large to read in one piece, with the fix that fits", async () => {
    vi.mocked(localFlagOn).mockResolvedValueOnce(true);
    fs.readFile.mockRejectedValueOnce(
      Object.assign(new Error("Cannot create a string longer than"), {
        code: "ERR_STRING_TOO_LONG",
      }),
    );
    const secrets = await transcriptSecrets(fs, runner, ROOT, paths);
    const [alpha] = secrets?.wrap([sourceOf("alpha")]) ?? [];

    await expect(alpha?.read()).resolves.toMatchObject({ id: "alpha" });
    expect(secrets?.faults).toEqual([
      expect.stringContaining(
        `The secret scan cannot read ${ALPHA} in one piece, because it is too large for a string. Pass --dir <transcripts> to a folder without it, then rerun harness hook retro-scan.`,
      ),
    ]);
  });

  it("rethrows a read failure with no known code, so a bug is not reported as a fault", async () => {
    vi.mocked(localFlagOn).mockResolvedValueOnce(true);
    fs.readFile.mockRejectedValueOnce(new Error("disk on fire"));
    const secrets = await transcriptSecrets(fs, runner, ROOT, paths);
    const [alpha] = secrets?.wrap([sourceOf("alpha")]) ?? [];

    await expect(alpha?.read()).rejects.toThrow("disk on fire");
    expect(secrets?.faults).toEqual([]);
  });
});

describe("transcriptSecrets: the transcripts whose text is withheld", () => {
  it("withholds a transcript with a finding, and no clean one", async () => {
    vi.mocked(localFlagOn).mockResolvedValueOnce(true);
    const secrets = await transcriptSecrets(fs, runner, ROOT, paths);
    const sources = secrets?.wrap([sourceOf("alpha"), sourceOf("bravo")]) ?? [];

    for (const source of sources) {
      await source.read();
    }

    expect([...(secrets?.withheld ?? [])]).toEqual(["alpha"]);
  });

  it("withholds a transcript whose secret scan failed", async () => {
    vi.mocked(localFlagOn).mockResolvedValueOnce(true);
    secretLines.mockRejectedValueOnce(
      new SecretScanError("trufflehog is not installed"),
    );
    const secrets = await transcriptSecrets(fs, runner, ROOT, paths);
    const [alpha] = secrets?.wrap([sourceOf("alpha")]) ?? [];

    await alpha?.read();

    expect([...(secrets?.withheld ?? [])]).toEqual(["alpha"]);
  });

  it("withholds a session whose transcript file is missing", async () => {
    vi.mocked(localFlagOn).mockResolvedValueOnce(true);
    const secrets = await transcriptSecrets(fs, runner, ROOT, paths);
    const [charlie] = secrets?.wrap([sourceOf("charlie")]) ?? [];

    await charlie?.read();

    expect([...(secrets?.withheld ?? [])]).toEqual(["charlie"]);
  });

  it("withholds a transcript that cannot be read", async () => {
    vi.mocked(localFlagOn).mockResolvedValueOnce(true);
    fs.readFile.mockRejectedValueOnce(
      Object.assign(new Error("ENOENT: no such file"), { code: "ENOENT" }),
    );
    const secrets = await transcriptSecrets(fs, runner, ROOT, paths);
    const [alpha] = secrets?.wrap([sourceOf("alpha")]) ?? [];

    await alpha?.read();

    expect([...(secrets?.withheld ?? [])]).toEqual(["alpha"]);
  });
});
