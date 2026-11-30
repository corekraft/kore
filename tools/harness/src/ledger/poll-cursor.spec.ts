import { beforeEach, describe, expect, it, vi } from "vitest";
import { PATH, fakeFileSystem } from "./ledger-support.js";
import { isTimestamp } from "./schema.js";
import {
  pollCursorPath,
  readPollCursor,
  writePollCursor,
} from "./poll-cursor.js";

// A factory, not an automock: an automock loads the real module, which the budget charges to each test.
vi.mock("./schema.js", () => ({ isTimestamp: vi.fn() }));

const CURSOR = `${PATH}.cursor`;

beforeEach(() => {
  vi.mocked(isTimestamp).mockImplementation(
    (value) => typeof value === "string" && value.endsWith("Z"),
  );
});

/** A file system holding the cursor file's `text`, or none. */
function holding(text?: string) {
  const fs = fakeFileSystem();
  fs.exists.mockResolvedValue(text !== undefined);
  fs.readFile.mockResolvedValue(text ?? "");
  fs.writeFile.mockResolvedValue();
  fs.remove.mockResolvedValue();
  return fs;
}

describe("the poll cursor: where each stepped pass resumes (#2517)", () => {
  it("lives in one file beside the ledger", () => {
    expect(pollCursorPath(PATH)).toBe(CURSOR);
  });

  it("reads as empty when there is no cursor file, so every pass starts at its beginning", async () => {
    const fs = holding();

    expect(await readPollCursor(fs, PATH)).toEqual({});
    expect(fs.readFile).not.toHaveBeenCalled();
  });

  it("reads each pass's resume point", async () => {
    const fs = holding(
      '{"signals":"2026-01-03T00:00:00Z","actions":"2026-01-02T00:00:00Z","ready":12,"overturns":40}\n',
    );

    expect(await readPollCursor(fs, PATH)).toEqual({
      signals: "2026-01-03T00:00:00Z",
      actions: "2026-01-02T00:00:00Z",
      ready: 12,
      overturns: 40,
    });
    expect(fs.readFile).toHaveBeenCalledWith(CURSOR);
  });

  it("drops what it cannot trust, so a damaged file only restarts the passes", async () => {
    expect(await readPollCursor(holding("not json"), PATH)).toEqual({});
    expect(
      await readPollCursor(
        holding(
          '{"signals":5,"actions":"yesterday","ready":"12","overturns":-1}',
        ),
        PATH,
      ),
    ).toEqual({});
  });

  it("writes one pass's point and keeps the others'", async () => {
    const fs = holding('{"signals":"2026-01-03T00:00:00Z","ready":12}');

    await writePollCursor(fs, PATH, { ready: 30 });

    expect(fs.writeFile).toHaveBeenCalledWith(
      CURSOR,
      '{"signals":"2026-01-03T00:00:00Z","ready":30}\n',
    );
  });

  it("clears a pass whose lap or catch-up finished", async () => {
    const fs = holding('{"signals":"2026-01-03T00:00:00Z","ready":12}');

    await writePollCursor(fs, PATH, { ready: undefined });

    expect(fs.writeFile).toHaveBeenCalledWith(
      CURSOR,
      '{"signals":"2026-01-03T00:00:00Z"}\n',
    );
  });

  it("removes the file once no pass has a point, and writes nothing", async () => {
    const fs = holding('{"ready":12}');

    await writePollCursor(fs, PATH, { ready: undefined });

    expect(fs.remove).toHaveBeenCalledWith(CURSOR);
    expect(fs.writeFile).not.toHaveBeenCalled();
  });

  it("touches nothing when no pass has a point and there is no file", async () => {
    const fs = holding();

    await writePollCursor(fs, PATH, { overturns: undefined });

    expect(fs.remove).not.toHaveBeenCalled();
    expect(fs.writeFile).not.toHaveBeenCalled();
  });
});
