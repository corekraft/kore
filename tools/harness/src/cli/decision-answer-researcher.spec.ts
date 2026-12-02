import { describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { briefFlags } from "../session/index.js";
import { researcherPortOf } from "./decision-answer-researcher.js";

// The researcher port is the one place decision answer starts a session (#2259, slice 3): it runs
// `session spawn --role researcher --no-wait` through the injected runner, from the repository root, and names
// the session it started. The runner is the only dependency the port reaches for a session; briefFlags, the session
// domain's helper that puts a long brief in a file (#3037), is another unit and is stood in here.
vi.mock("../session/index.js", () => ({
  briefFlags: vi.fn(
    (_fs: unknown, _root: string, _name: string, brief: string) =>
      Promise.resolve(["--brief", brief]),
  ),
}));

const ROOT = "/repo";
const NAME = "reading-2300-1764410405";
const BRIEF = "Read back the owner's free-text reply on decision #2300.";
const HARNESS = "/repo/skills/bin/harness.mjs";
const FS = {
  writeFile: vi.fn<(path: string, text: string) => Promise<void>>(),
};

describe("researcherPortOf hands a brief over the inline limit to session spawn as --brief-file (#3037)", () => {
  it("passes the brief to briefFlags with the checkout and the name, and spawns with the flags it returns", async () => {
    const run = vi.fn<Runner["run"]>();
    run.mockResolvedValueOnce({ stdout: "", stderr: "", code: 0 });
    const big = "r".repeat(200_000);
    const path = `${ROOT}/.kore/brief/${NAME}.task.md`;
    vi.mocked(briefFlags).mockResolvedValueOnce(["--brief-file", path]);
    const port = researcherPortOf({ run }, ROOT, FS);

    await port.spawn({ name: NAME, brief: big });

    expect(briefFlags).toHaveBeenCalledExactlyOnceWith(FS, ROOT, NAME, big);
    expect(run).toHaveBeenCalledExactlyOnceWith(
      "node",
      [
        HARNESS,
        "session",
        "spawn",
        "--role",
        "researcher",
        "--name",
        NAME,
        "--brief-file",
        path,
        "--no-wait",
      ],
      { cwd: ROOT },
    );
  });
});

describe("researcherPortOf starts the researcher through session spawn, and waits for nothing", () => {
  it("runs session spawn for the researcher role with its name and brief, --no-wait, from the repository root", async () => {
    const run = vi.fn<Runner["run"]>();
    run.mockResolvedValueOnce({ stdout: "", stderr: "", code: 0 });
    const port = researcherPortOf({ run }, ROOT, FS);

    const result = await port.spawn({ name: NAME, brief: BRIEF });

    expect(run).toHaveBeenCalledTimes(1);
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
