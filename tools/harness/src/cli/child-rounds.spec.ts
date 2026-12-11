import { describe, expect, it, vi } from "vitest";
import type { CliDeps } from "../runtime/index.js";
import { bundleFile, parseEvery, runRound } from "./child-rounds.js";

const depsWith = (extra: Partial<CliDeps>): CliDeps =>
  ({ cwd: "/repo", ...extra }) as unknown as CliDeps;

describe("bundleFile", () => {
  it("names the bundle file this process runs from, so a round starts the same bundle", () => {
    expect(
      bundleFile(
        depsWith({ bundleUrl: "file:///repo/skills/bin/harness.mjs" }),
      ),
    ).toBe("/repo/skills/bin/harness.mjs");
  });

  it("names nothing when the run knows no bundle, so the caller can refuse before looping", () => {
    expect(bundleFile(depsWith({}))).toBeUndefined();
  });
});

describe("runRound", () => {
  it("runs the bundle in a new child process of this one, from the working directory, through the runner", async () => {
    const result = { stdout: "ok\n", stderr: "", code: 0 };
    const run = vi.fn().mockResolvedValue(result);
    const deps = depsWith({ runner: { run } });

    expect(
      await runRound(deps, "/repo/skills/bin/harness.mjs", [
        "orchestrate",
        "self-update",
      ]),
    ).toBe(result);
    expect(run).toHaveBeenCalledWith(
      process.execPath,
      ["/repo/skills/bin/harness.mjs", "orchestrate", "self-update"],
      { cwd: "/repo" },
    );
  });
});

describe("parseEvery", () => {
  it("reads no period when --every is not given", () => {
    expect(parseEvery(undefined)).toBeUndefined();
  });

  it("turns whole seconds into milliseconds", () => {
    expect(parseEvery("300")).toEqual({ ms: 300_000 });
  });

  it.each(["0", "-5", "1.5", "soon", "", true])(
    "refuses --every %j and shows a valid one",
    (value) => {
      expect(parseEvery(value)).toEqual({
        error: `Invalid --every "${String(value)}". Use a whole number of seconds, such as 300.`,
      });
    },
  );
});
