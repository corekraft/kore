import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  PIN_DOC_HINT,
  PIN_INSTALL,
  failed,
  ok,
  scripted,
} from "./hc-terminals-support.js";

vi.mock("./port.js", () => ({
  terminalError: vi.fn((kind: string, message: string, hint?: string) => ({
    error: { kind, message, hint },
  })),
}));

let checkHcVersion: typeof import("./hc-version.js").checkHcVersion;
beforeEach(async () => {
  vi.resetModules();
  ({ checkHcVersion } = await import("./hc-version.js"));
});

describe("checkHcVersion", () => {
  it("passes when hc --version prints the pin, and runs hc only once per process", async () => {
    const runner = scripted(ok("hc 0.1.23\n"));
    expect(await checkHcVersion(runner)).toBeUndefined();
    expect(await checkHcVersion(runner)).toBeUndefined();
    expect(runner.run.mock.calls).toEqual([["hc", ["--version"]]]);
  });

  it("says that hc did not answer and how to look, and asks again at the next call", async () => {
    const runner = scripted(failed(124, "timed out"), ok("hc 0.1.23\n"));

    expect(await checkHcVersion(runner)).toEqual({
      error: {
        kind: "timeout",
        message: "hc --version did not answer in time",
        hint: 'run "hc --version" to see why it does not return, then run the command again',
      },
    });
    expect(await checkHcVersion(runner)).toBeUndefined();
  });

  it("fails closed on a mismatched version, naming the pin and the install command", async () => {
    expect(await checkHcVersion(scripted(ok("hc 0.1.21\n")))).toEqual({
      error: {
        kind: "unavailable",
        message: "hc 0.1.21 is installed, but kore pins hc 0.1.23",
        hint: PIN_INSTALL,
      },
    });
  });

  it("reports a missing binary as not installed, and points at the pin doc rather than hc update", async () => {
    expect(
      await checkHcVersion(scripted(failed(127, "spawn hc ENOENT"))),
    ).toEqual({
      error: {
        kind: "unavailable",
        message:
          "hc is not installed or not on PATH: hc --version exited with code 127",
        hint: PIN_DOC_HINT,
      },
    });
  });

  it("reports any other failing exit as exited with its code, with stderr, and not as not installed", async () => {
    expect(await checkHcVersion(scripted(failed(2, "boom\n")))).toEqual({
      error: {
        kind: "unavailable",
        message: "hc --version exited with code 2: boom",
        hint: PIN_DOC_HINT,
      },
    });
  });

  it("keeps a failed check for the rest of the process, so later calls fail the same way without running hc", async () => {
    const runner = scripted(failed(127, "spawn hc ENOENT"));
    const first = await checkHcVersion(runner);
    expect(await checkHcVersion(runner)).toEqual(first);
    expect(runner.run.mock.calls).toHaveLength(1);
  });
});
