import { describe, expect, it, vi } from "vitest";
import type { Mock } from "vitest";
import { checkHcVersion } from "./hc-version.js";
import { parseEventLine } from "./hc-events.js";
import { noteForLine } from "./hc-line-note.js";
import { HcTerminals } from "./HcTerminals.js";
import type { LineStream } from "../runtime/index.js";
import { scripted } from "./hc-terminals-support.js";
import type { TerminalEvent } from "./port.js";

// The unit is the adapter's events method: its version check, its line parser and its note are doubles here (ADR 0098).
// The parser has its own spec, which reads hc's recorded lines; the note has its own spec too.
vi.mock("./hc-version.js", () => ({
  checkHcVersion: vi.fn(async () => undefined),
}));
vi.mock("./hc-events.js", () => ({ parseEventLine: vi.fn() }));
vi.mock("./hc-line-note.js", () => ({ noteForLine: vi.fn() }));

/** A LineStream that yields these lines, and records the command it was asked to run. */
function streamOf(...printed: string[]): LineStream & { lines: Mock } {
  return {
    lines: vi.fn((_command: string, _args: readonly string[]) =>
      (async function* () {
        yield* printed;
      })(),
    ),
  };
}

/** The items a stream yields, in order, up to its end or its error. */
async function collect(stream: AsyncIterable<unknown>): Promise<unknown[]> {
  const seen: unknown[] = [];
  for await (const item of stream) {
    seen.push(item);
  }
  return seen;
}

describe("HcTerminals: events follows hc events --json, one event per line it reads", () => {
  it("yields what the parser reads from each line, in line order", async () => {
    const snapshot: TerminalEvent[] = [{ kind: "changed", terminal: "t2" }];
    const finish: TerminalEvent[] = [{ kind: "finished", terminal: "t2" }];
    vi.mocked(parseEventLine).mockImplementation((line) =>
      line === "snapshot" ? snapshot : finish,
    );
    const lines = streamOf("snapshot", "finish");
    expect(
      await collect(
        new HcTerminals({ runner: scripted(), env: {}, lines }).events(),
      ),
    ).toEqual([...snapshot, ...finish]);
    expect(vi.mocked(parseEventLine).mock.calls).toEqual([
      ["snapshot"],
      ["finish"],
    ]);
  });

  it("reads a heartbeat line as no event and keeps following the stream, rather than ending it", async () => {
    const finish: TerminalEvent[] = [{ kind: "finished", terminal: "t2" }];
    vi.mocked(parseEventLine).mockImplementation((line) =>
      line === "heartbeat" ? [] : finish,
    );
    const lines = streamOf("heartbeat", "finish");
    expect(
      await collect(
        new HcTerminals({ runner: scripted(), env: {}, lines }).events(),
      ),
    ).toEqual(finish);
  });

  it("follows the terminal and label filters as separate hc events flags, after --json", async () => {
    const lines = streamOf();
    await collect(
      new HcTerminals({ runner: scripted(), env: {}, lines }).events({
        terminal: "t2",
        labels: { "kore-session": "s1" },
      }),
    );
    expect(lines.lines.mock.calls).toEqual([
      [
        "hc",
        ["events", "--json", "--terminal", "t2", "--label", "kore-session=s1"],
      ],
    ]);
  });

  it("refuses to stream when hc is not the pinned version, and starts no stream", async () => {
    vi.mocked(checkHcVersion).mockResolvedValueOnce({
      error: {
        kind: "unavailable",
        message: "hc is 0.1.20",
        hint: "install the pin",
      },
    });
    const lines = streamOf();
    await expect(
      collect(new HcTerminals({ runner: scripted(), env: {}, lines }).events()),
    ).rejects.toThrow("hc is 0.1.20 (install the pin)");
    expect(lines.lines).not.toHaveBeenCalled();
  });
});

describe("HcTerminals: events passes over a line that is no event", () => {
  it("yields a notice with the line's note for a line the parser refuses, and keeps following the stream", async () => {
    const finish: TerminalEvent[] = [{ kind: "finished", terminal: "t2" }];
    vi.mocked(parseEventLine)
      .mockReturnValueOnce(undefined)
      .mockReturnValue(finish);
    vi.mocked(noteForLine).mockReturnValueOnce('"garbage"');
    const lines = streamOf("garbage", "finish");
    const seen = await collect(
      new HcTerminals({ runner: scripted(), env: {}, lines }).events(),
    );
    expect(seen).toEqual([{ notice: '"garbage"' }, ...finish]);
    expect(noteForLine).toHaveBeenCalledWith("garbage");
  });
});
