import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { waitForLog } from "./agent-substrate-egress-probe-support.js";

const fakeDocker = vi.hoisted(() => ({
  logs: new Map<string, { stdout: string; stderr: string }>(),
}));

vi.mock("node:child_process", () => {
  const execFile = () => undefined;
  Object.defineProperty(execFile, Symbol.for("nodejs.util.promisify.custom"), {
    value: async (_file: string, args: string[]) => {
      const output = fakeDocker.logs.get(args[1]!);
      if (!output) {
        throw new Error(`No container named ${args[1]} in the fake docker`);
      }
      return output;
    },
  });
  return { execFile };
});

const container = "probe-origin-origin";
const text = "http listening on 80";

describe("waiting for a container to log a text", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    fakeDocker.logs.clear();
  });

  test("resolves when the text is already in the container's stderr", async () => {
    fakeDocker.logs.set(container, { stdout: "", stderr: `${text}\n` });
    await expect(waitForLog(container, [text])).resolves.toBeUndefined();
  });

  test("resolves when the text is in the container's stdout", async () => {
    fakeDocker.logs.set(container, { stdout: `${text}\n`, stderr: "" });
    await expect(waitForLog(container, [text])).resolves.toBeUndefined();
  });

  test("keeps polling until the container logs the text", async () => {
    fakeDocker.logs.set(container, { stdout: "", stderr: "booting\n" });
    let settled = false;
    const waiting = waitForLog(container, [text]).then(() => {
      settled = true;
    });
    await vi.advanceTimersByTimeAsync(500);
    expect(settled).toBe(false);
    fakeDocker.logs.set(container, { stdout: "", stderr: `booting\n${text}\n` });
    await vi.advanceTimersByTimeAsync(200);
    await waiting;
    expect(settled).toBe(true);
  });

  test("resolves when a log holds two texts in any order", async () => {
    fakeDocker.logs.set(container, {
      stdout: "",
      stderr: `https listening on 443\n${text}\n`,
    });
    await expect(
      waitForLog(container, [text, "https listening on 443"]),
    ).resolves.toBeUndefined();
  });

  test("gives up after 60 seconds, 100ms apart, with an error that names the container, the missing texts and the log text", async () => {
    fakeDocker.logs.set(container, { stdout: "", stderr: "" });
    let failure: unknown;
    const waiting = waitForLog(container, [text]).catch((error: unknown) => {
      failure = error;
    });
    await vi.advanceTimersByTimeAsync(59_900);
    expect(failure).toBeUndefined();
    await vi.advanceTimersByTimeAsync(100);
    await waiting;
    expect(failure).toEqual(
      new Error(
        `Container ${container} did not log "${text}" within 60 seconds. Full log of ${container}:\n\nRun docker logs ${container} to see what it printed.`,
      ),
    );
  });
});
