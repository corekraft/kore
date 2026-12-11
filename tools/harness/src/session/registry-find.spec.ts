import { beforeEach, describe, expect, it, vi } from "vitest";
import { mainRoot } from "../runtime/index.js";
import { fakeDeps, type FakeDeps } from "./deps-support.js";
import { sessionNameError } from "./names.js";
import { SessionRegistry, type SessionRecord } from "./registry.js";

vi.mock("./names.js", () => ({ sessionNameError: vi.fn() }));

vi.mock("../runtime/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../runtime/index.js")>()),
  mainRoot: vi.fn(),
}));

const HC: SessionRecord = {
  version: 1,
  backend: "hc",
  terminal: "t7",
  name: "image-trust-writer",
  paneId: "t7",
  model: "claude-sonnet-5-5",
  role: "writer",
  effort: "high",
  createdAt: "2026-01-02T03:04:05.000Z",
};

beforeEach(() => {
  vi.mocked(mainRoot).mockResolvedValue("/main");
  vi.mocked(sessionNameError).mockReturnValue(undefined);
});

async function openWith(deps: FakeDeps): Promise<SessionRegistry> {
  return SessionRegistry.open(deps);
}
describe("SessionRegistry.findByTerminal", () => {
  it("returns the open record whose hc terminal is the id, and no other", async () => {
    const deps = fakeDeps();
    deps.fs.exists.mockResolvedValue(true);
    deps.fs.readdir.mockResolvedValue([
      "other-writer.json",
      "image-trust-writer.json",
    ]);
    deps.fs.readFile.mockImplementation((path: string) =>
      Promise.resolve(
        JSON.stringify(
          path.endsWith("other-writer.json")
            ? { ...HC, name: "other-writer", terminal: "t9" }
            : HC,
        ),
      ),
    );

    const registry = await openWith(deps);

    expect(await registry.findByTerminal("t7")).toStrictEqual(HC);
  });

  it("returns undefined when the only record naming the terminal is closed", async () => {
    const deps = fakeDeps();
    deps.fs.exists.mockResolvedValue(true);
    deps.fs.readdir.mockResolvedValue(["image-trust-writer.json"]);
    deps.fs.readFile.mockResolvedValue(
      JSON.stringify({ ...HC, closedAt: "2026-01-02T03:06:00.000Z" }),
    );

    const registry = await openWith(deps);

    expect(await registry.findByTerminal("t7")).toBeUndefined();
  });

  it("returns undefined, without listing, when no state directory exists yet", async () => {
    const deps = fakeDeps();
    deps.fs.exists.mockResolvedValue(false);

    const registry = await openWith(deps);

    expect(await registry.findByTerminal("t7")).toBeUndefined();
    expect(deps.fs.readdir).not.toHaveBeenCalled();
  });
});

describe("SessionRegistry.findByTerminal with the terminal's hc name", () => {
  it("reads only the named record when it is open and belongs to the terminal", async () => {
    const deps = fakeDeps();
    deps.fs.exists.mockResolvedValue(true);
    deps.fs.readFile.mockResolvedValue(JSON.stringify(HC));

    const registry = await openWith(deps);

    expect(
      await registry.findByTerminal("t7", "image-trust-writer"),
    ).toStrictEqual(HC);
    expect(deps.fs.readdir).not.toHaveBeenCalled();
    expect(deps.fs.readFile.mock.calls).toStrictEqual([
      ["/main/.kore/state/sessions/image-trust-writer.json"],
    ]);
  });

  it("scans every record when the named record belongs to another terminal", async () => {
    const deps = fakeDeps();
    deps.fs.exists.mockResolvedValue(true);
    deps.fs.readdir.mockResolvedValue([
      "other-writer.json",
      "image-trust-writer.json",
    ]);
    deps.fs.readFile.mockImplementation((path: string) =>
      Promise.resolve(
        JSON.stringify(
          path.endsWith("other-writer.json")
            ? { ...HC, name: "other-writer", terminal: "t9" }
            : HC,
        ),
      ),
    );

    const registry = await openWith(deps);

    expect(await registry.findByTerminal("t7", "other-writer")).toStrictEqual(
      HC,
    );
    expect(deps.fs.readdir).toHaveBeenCalledOnce();
  });

  it("scans, and reads no file by that name, when the name is not a session name", async () => {
    const deps = fakeDeps();
    deps.fs.exists.mockResolvedValue(true);
    deps.fs.readdir.mockResolvedValue(["image-trust-writer.json"]);
    deps.fs.readFile.mockResolvedValue(JSON.stringify(HC));
    vi.mocked(sessionNameError).mockReturnValue("not a session name");

    const registry = await openWith(deps);

    expect(await registry.findByTerminal("t7", "../escape")).toStrictEqual(HC);
    expect(sessionNameError).toHaveBeenCalledWith("../escape");
    expect(deps.fs.readFile.mock.calls).toStrictEqual([
      ["/main/.kore/state/sessions/image-trust-writer.json"],
    ]);
  });
});
