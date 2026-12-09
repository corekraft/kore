import { join, resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mainRoot } from "../runtime/index.js";
import { fakeDeps, type FakeDeps } from "./deps-support.js";
import { SessionRegistry, type SessionRecord } from "./registry.js";

vi.mock("node:path");
vi.mock("../runtime/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../runtime/index.js")>()),
  mainRoot: vi.fn(),
}));

const STATE = "/main/.kore/state/sessions";
const RECORD: SessionRecord = {
  name: "image-trust-writer",
  paneId: "w3:p9",
  callerPane: "w3:p1",
  model: "claude-sonnet-5-5",
  role: "writer",
  effort: "high",
  createdAt: "2026-01-02T03:04:05.000Z",
};

async function openWith(deps: FakeDeps): Promise<SessionRegistry> {
  return SessionRegistry.open(deps);
}

beforeEach(() => {
  vi.mocked(join).mockImplementation((...parts: string[]) => parts.join("/"));
  vi.mocked(resolve).mockImplementation((...parts: string[]) =>
    parts.join("/"),
  );
  vi.mocked(mainRoot).mockResolvedValue("/main");
});

describe("SessionRegistry.all", () => {
  it("lists the readable records and each unreadable file with its terminal, and none before the directory exists", async () => {
    const deps = fakeDeps();
    vi.mocked(deps.fs.exists).mockResolvedValueOnce(false);
    expect(await (await openWith(deps)).all()).toEqual({
      records: [],
      unreadable: [],
    });
    vi.mocked(deps.fs.exists).mockResolvedValue(true);
    vi.mocked(deps.fs.readdir).mockResolvedValue(["a.json", "b.json", "c.txt"]);
    vi.mocked(deps.fs.readFile).mockImplementation(async (path) =>
      path.endsWith("a.json") ? '{"terminal": "t9", ' : JSON.stringify(RECORD),
    );
    expect(await (await openWith(deps)).all()).toEqual({
      records: [RECORD],
      unreadable: [
        {
          file: `${STATE}/a.json`,
          reason: expect.stringContaining("is not a valid session record"),
          terminal: "t9",
        },
      ],
    });
  });
});

describe("SessionRegistry.named", () => {
  it("reads the one record and never lists the directory", async () => {
    const deps = fakeDeps();
    vi.mocked(deps.fs.exists).mockResolvedValue(true);
    vi.mocked(deps.fs.readFile).mockResolvedValue(JSON.stringify(RECORD));

    expect(await (await openWith(deps)).named("image-trust-writer")).toEqual({
      records: [RECORD],
      unreadable: [],
    });
    expect(vi.mocked(deps.fs.readFile).mock.calls).toEqual([
      [`${STATE}/image-trust-writer.json`],
    ]);
    expect(deps.fs.readdir).not.toHaveBeenCalled();
  });

  it("names no record when the file does not exist", async () => {
    const deps = fakeDeps();
    vi.mocked(deps.fs.exists).mockResolvedValue(false);

    expect(await (await openWith(deps)).named("plan-lead")).toEqual({
      records: [],
      unreadable: [],
    });
  });

  it("reports the file with its terminal when it cannot be read as a record", async () => {
    const deps = fakeDeps();
    vi.mocked(deps.fs.exists).mockResolvedValue(true);
    vi.mocked(deps.fs.readFile).mockResolvedValue('{"terminal": "t9", ');

    expect(await (await openWith(deps)).named("image-trust-writer")).toEqual({
      records: [],
      unreadable: [
        {
          file: `${STATE}/image-trust-writer.json`,
          reason: `Session state ${STATE}/image-trust-writer.json is not a valid session record; delete it and spawn the session again.`,
          terminal: "t9",
        },
      ],
    });
  });

  it("rethrows a fault that is not about the record", async () => {
    const deps = fakeDeps();
    vi.mocked(deps.fs.exists).mockResolvedValue(true);
    vi.mocked(deps.fs.readFile).mockRejectedValue(new Error("disk on fire"));

    await expect(
      (await openWith(deps)).named("image-trust-writer"),
    ).rejects.toThrow("disk on fire");
  });
});
