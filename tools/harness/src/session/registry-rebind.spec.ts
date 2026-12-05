import { join, resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mainRoot } from "../runtime/index.js";
import { fakeDeps } from "./deps-support.js";
import { SessionRegistry, type SessionRecord } from "./registry.js";

vi.mock("node:path");
vi.mock("../runtime/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../runtime/index.js")>()),
  mainRoot: vi.fn(),
}));

const FILE = "/main/.kore/state/sessions/image-trust-writer.json";
const RECORD: SessionRecord = {
  name: "image-trust-writer",
  paneId: "w3:p9",
  terminal: "t1",
  model: "claude-sonnet-5-5",
  role: "writer",
  effort: "high",
  createdAt: "2026-01-02T03:04:05.000Z",
};
const CLOSED = { ...RECORD, closedAt: "2026-01-02T03:06:00.000Z" };

beforeEach(() => {
  vi.mocked(join).mockImplementation((...parts: string[]) => parts.join("/"));
  vi.mocked(resolve).mockImplementation((...parts: string[]) =>
    parts.join("/"),
  );
  vi.mocked(mainRoot).mockResolvedValue("/main");
});

describe("SessionRegistry.rebind", () => {
  it("points an open record at the terminal hc gave its pane again, and keeps the rest", async () => {
    const deps = fakeDeps();
    deps.fs.exists.mockResolvedValue(true);
    deps.fs.readFile.mockResolvedValue(JSON.stringify(RECORD));

    const registry = await SessionRegistry.open(deps);
    await registry.rebind("image-trust-writer", "t9");

    expect(deps.fs.writeFile).toHaveBeenCalledExactlyOnceWith(
      FILE,
      `${JSON.stringify({ ...RECORD, terminal: "t9" }, null, 2)}\n`,
    );
  });

  it("leaves a closed record alone, so a finished session is not revived", async () => {
    const deps = fakeDeps();
    deps.fs.exists.mockResolvedValue(true);
    deps.fs.readFile.mockResolvedValue(JSON.stringify(CLOSED));

    const registry = await SessionRegistry.open(deps);
    await registry.rebind("image-trust-writer", "t9");

    expect(deps.fs.writeFile).not.toHaveBeenCalled();
  });

  it("does nothing when no record exists for the name", async () => {
    const deps = fakeDeps();
    deps.fs.exists.mockResolvedValue(false);

    const registry = await SessionRegistry.open(deps);
    await registry.rebind("image-trust-writer", "t9");

    expect(deps.fs.writeFile).not.toHaveBeenCalled();
  });
});
