import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FileSystem, Runner } from "../runtime/index.js";
import { briefArgs } from "../session/index.js";
import { researcherPortOf } from "./decision-answer-researcher.js";

// The researcher port is the one place decision answer starts a session (#2259, slice 3): it runs
// `session spawn --role researcher --no-wait` through the injected runner, from the repository root, and names
// the session it started. The brief goes through briefArgs (ADR 0098: a unit of its own, so mocked here).

vi.mock("../session/index.js", () => ({ briefArgs: vi.fn() }));

const ROOT = "/repo";
const NAME = "reading-2300-1764410405";
const BRIEF = "Read back the owner's free-text reply on decision #2300.";
const LONG = "x".repeat(200_000);
const FILE = `${ROOT}/.kore/brief/${NAME}.task.md`;
const FS = { writeFile: vi.fn() } as unknown as FileSystem;
const HARNESS = "/repo/skills/bin/harness.mjs";

beforeEach(() => {
  vi.mocked(briefArgs).mockReset();
  vi.mocked(briefArgs).mockResolvedValue(["--brief", BRIEF]);
});

describe("researcherPortOf starts the researcher through session spawn, and waits for nothing", () => {
  it("runs session spawn for the researcher role with its name and brief, --no-wait, from the repository root", async () => {
    const run = vi.fn<Runner["run"]>();
    run.mockResolvedValueOnce({ stdout: "", stderr: "", code: 0 });
    const port = researcherPortOf({ run }, ROOT, FS);

    const result = await port.spawn({ name: NAME, brief: BRIEF });

    expect(run).toHaveBeenCalledTimes(1);
    expect(briefArgs).toHaveBeenCalledExactlyOnceWith(FS, ROOT, NAME, BRIEF);
    expect(run).toHaveBeenCalledWith(
      "node",
      [
        HARNESS,
        "session",
        "spawn",
        "--role",
        "researcher",
        "--name",
        NAME,
        "--brief",
        BRIEF,
        "--no-wait",
      ],
      { cwd: ROOT },
    );
    expect(result).toEqual({ ok: true });
  });

  it("gives a 200000-byte brief to session spawn as --brief-file, never on argv", async () => {
    vi.mocked(briefArgs).mockResolvedValue(["--brief-file", FILE]);
    const run = vi.fn<Runner["run"]>();
    run.mockResolvedValueOnce({ stdout: "", stderr: "", code: 0 });
    const port = researcherPortOf({ run }, ROOT, FS);

    const result = await port.spawn({ name: NAME, brief: LONG });

    expect(briefArgs).toHaveBeenCalledExactlyOnceWith(FS, ROOT, NAME, LONG);
    const [, args] = run.mock.calls[0] as [string, string[], unknown];
    expect(args).toEqual(
      expect.arrayContaining(["--brief-file", FILE, "--no-wait"]),
    );
    expect(args).not.toContain("--brief");
    expect(args).not.toContain(LONG);
    expect(args.every((arg) => Buffer.byteLength(arg) <= 128 * 1024)).toBe(
      true,
    );
    expect(result).toEqual({ ok: true });
  });

  it("a spawn that fails names the session and the cause from stderr, and reports no session as started", async () => {
    const run = vi.fn<Runner["run"]>();
    run.mockResolvedValueOnce({
      stdout: "",
      stderr: "no hc terminal\n",
      code: 1,
    });
    const port = researcherPortOf({ run }, ROOT, FS);

    const result = await port.spawn({ name: NAME, brief: BRIEF });

    expect(result).toEqual({
      ok: false,
      error: `session spawn failed for ${NAME}: no hc terminal`,
    });
  });

  it("a failed spawn with no stderr still says what failed, rather than an empty cause", async () => {
    const run = vi.fn<Runner["run"]>();
    run.mockResolvedValueOnce({ stdout: "", stderr: "", code: 1 });
    const port = researcherPortOf({ run }, ROOT, FS);

    const result = await port.spawn({ name: NAME, brief: BRIEF });

    expect(result).toEqual({
      ok: false,
      error: `session spawn failed for ${NAME}: no output`,
    });
  });
});
