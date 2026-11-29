// The hook-times file's lines: one JSON object per hook run, written beside the ledger and read back for one window. Pure: text in, lines out.
import { describe, expect, it } from "vitest";
import {
  HOOK_TIMES_FILE,
  hookTimeLine,
  parseHookTimes,
} from "./hook-time-file.js";

const WINDOW = {
  since: new Date("2026-11-29T10:00:00.000Z"),
  until: new Date("2026-11-29T11:00:00.000Z"),
};

const run = {
  at: "2026-11-29T10:30:00.000Z",
  hook: "guard",
  cpuMs: 412.3,
  session: "s1",
};

describe("the hook-times file", () => {
  it("lives beside the ledger in the state directory, never in the ledger itself", () => {
    expect(HOOK_TIMES_FILE).toBe(".kore/state/hook-times.jsonl");
  });

  it("writes one run as one JSON line, ending in a newline", () => {
    expect(hookTimeLine(run)).toBe(`${JSON.stringify(run)}\n`);
  });
});

describe("reading the hook-times file for a window", () => {
  it("reads back the runs it wrote, with or without a session", () => {
    const { session, ...noSession } = run;
    expect(session).toBe("s1");
    const text = hookTimeLine(run) + hookTimeLine(noSession);
    expect(parseHookTimes(text, WINDOW)).toEqual({
      times: [run, noSession],
      skipped: 0,
    });
  });

  it("keeps a run at the window's start and leaves out one at its end", () => {
    const start = { ...run, at: "2026-11-29T10:00:00.000Z" };
    const end = { ...run, at: "2026-11-29T11:00:00.000Z" };
    const before = { ...run, at: "2026-11-29T09:59:59.999Z" };
    const text = [start, end, before].map(hookTimeLine).join("");
    expect(parseHookTimes(text, WINDOW)).toEqual({
      times: [start],
      skipped: 0,
    });
  });

  it("reads an empty file as no runs", () => {
    expect(parseHookTimes("", WINDOW)).toEqual({ times: [], skipped: 0 });
  });

  it.each([
    ["a torn line", '{"at":"2026-11-29T10:30:00.000Z","hook":"gu'],
    ["a line that is not an object", "42"],
    ["a run with no hook", JSON.stringify({ ...run, hook: "" })],
    ["a run with a negative CPU", JSON.stringify({ ...run, cpuMs: -1 })],
    ["a run with no CPU", JSON.stringify({ ...run, cpuMs: "fast" })],
    ["a run with an unreadable time", JSON.stringify({ ...run, at: "later" })],
    ["a run whose session is not text", JSON.stringify({ ...run, session: 7 })],
  ])("skips %s and counts it", (_name, line) => {
    const text = `${line}\n${hookTimeLine(run)}`;
    expect(parseHookTimes(text, WINDOW)).toEqual({
      times: [run],
      skipped: 1,
    });
  });
});
