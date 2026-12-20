import { beforeEach, describe, expect, it, vi } from "vitest";
import { mainRoot } from "../runtime/index.js";
import { FakeTerminals } from "../terminal/index.js";
import { terminalsFor } from "./backend.js";
import {
  asRegistry,
  fakeDeps,
  fakeRegistry,
  type FakeDeps,
} from "./deps-support.js";
import type { CliDeps } from "../runtime/index.js";
import type { SessionRecord, SessionRegistry } from "./registry.js";
import { reserve } from "./spawn-hc-place.js";
import { isSessionClosed } from "./session-closed.js";
import { sessionStuckStartFreesFor } from "./stuck-start-flag.js";
import { place, removeHint } from "./worktree.js";
import { judgeKoreSetup } from "./judge-kore-setup.js";

const opener = vi.hoisted(() => ({
  open: vi.fn<(deps: CliDeps) => Promise<SessionRegistry>>(),
}));

vi.mock("./registry.js", () => ({ SessionRegistry: opener }));
vi.mock("./worktree.js");
vi.mock("./backend.js", () => ({ terminalsFor: vi.fn() }));
vi.mock("./session-closed.js", () => ({ isSessionClosed: vi.fn() }));
vi.mock("./judge-kore-setup.js", () => ({ judgeKoreSetup: vi.fn() }));
vi.mock("./stuck-start-flag.js", () => ({
  sessionStuckStartFreesFor: vi.fn(),
}));
vi.mock("../runtime/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../runtime/index.js")>()),
  mainRoot: vi.fn(),
}));

let deps: FakeDeps;
let registry: ReturnType<typeof fakeRegistry>;
let terminals: FakeTerminals;

beforeEach(() => {
  vi.clearAllMocks();
  deps = fakeDeps();
  registry = fakeRegistry();
  registry.unavailable.mockResolvedValue(undefined);
  opener.open.mockImplementation(async () => asRegistry(registry));
  vi.mocked(mainRoot).mockResolvedValue("/main");
  vi.mocked(sessionStuckStartFreesFor).mockResolvedValue(false);
  vi.mocked(place).mockResolvedValue({ cwd: "/repo", left: "" });
  vi.mocked(judgeKoreSetup).mockResolvedValue(undefined);
  terminals = new FakeTerminals();
  vi.mocked(terminalsFor).mockReturnValue(terminals);
});

function hcRecord(name: string, terminal: string): SessionRecord {
  return {
    version: 1,
    backend: "hc",
    name,
    paneId: "",
    terminal,
    model: "claude-sonnet-5-5",
    role: "reader",
    effort: "high",
    createdAt: "2026-11-15T11:00:00.000Z",
  };
}

describe("reserve refuses a name whose record is still open, and places nothing", () => {
  it("refuses with the registry's reason, rewritten for an hc session, and never places a directory", async () => {
    registry.unavailable.mockResolvedValue(
      "A session record for image-trust-reader (terminal t7) already exists and is not closed.",
    );

    await expect(reserve(deps, {}, "image-trust-reader")).resolves.toEqual({
      error:
        "A session record for image-trust-reader (terminal t7) already exists and is not closed.",
    });
    expect(place).not.toHaveBeenCalled();
  });
});

describe("reserve places the session and names the main checkout", () => {
  it("places the caller's directory when there is no worktree, and reserves the registry", async () => {
    await expect(reserve(deps, {}, "image-trust-reader")).resolves.toEqual({
      registry: asRegistry(registry),
      cwd: "/repo",
      main: "/main",
    });
    expect(place).toHaveBeenCalledExactlyOnceWith(
      deps,
      {},
      "image-trust-reader",
    );
  });

  it("returns the worktree it placed, so the record can name it", async () => {
    const worktree = { path: "/repo/.claude/worktrees/x", branch: "feat/x" };
    vi.mocked(place).mockResolvedValue({
      cwd: worktree.path,
      left: "",
      worktree,
    });

    await expect(reserve(deps, { worktree: true }, "x")).resolves.toEqual({
      registry: asRegistry(registry),
      cwd: worktree.path,
      main: "/main",
      worktree,
    });
  });

  it("refuses when the placement fails, with the placement's own reason", async () => {
    vi.mocked(place).mockResolvedValue({ error: "git worktree add failed" });

    await expect(reserve(deps, {}, "x")).resolves.toEqual({
      error: "git worktree add failed",
    });
  });

  it("refuses when there is no main checkout to keep state in, and says how to name one", async () => {
    vi.mocked(mainRoot).mockResolvedValue(undefined);

    await expect(reserve(deps, {}, "x")).resolves.toEqual({
      error:
        "Cannot find the main checkout to keep session state in. Run inside the repository or set KORE_ROOT to its root.",
    });
  });
});

describe("reserve sets up the judge's kore CLI in the checkout it placed", () => {
  it("runs the kore setup for a judge in the placed directory", async () => {
    vi.mocked(judgeKoreSetup).mockResolvedValue(undefined);

    await reserve(deps, {}, "pr7-judge", "judge");

    expect(judgeKoreSetup).toHaveBeenCalledExactlyOnceWith(
      deps,
      "judge",
      "/repo",
    );
  });

  it("refuses a judge whose kore setup fails, naming the removal hint of its worktree", async () => {
    const worktree = {
      path: "/repo/.claude/worktrees/pr7-judge",
      branch: "pr7-judge",
    };
    vi.mocked(place).mockResolvedValue({
      cwd: worktree.path,
      left: "",
      worktree,
    });
    vi.mocked(judgeKoreSetup).mockResolvedValue(
      "Building the kore CLI failed.",
    );
    vi.mocked(removeHint).mockReturnValue("HINT");

    await expect(reserve(deps, {}, "pr7-judge", "judge")).resolves.toEqual({
      error: "Building the kore CLI failed. HINT",
    });
    expect(removeHint).toHaveBeenCalledWith(worktree);
  });
});

describe("reserve passes session-stuck-start-frees to the closed check (#2848)", () => {
  it("passes false when the flag is off, so a stuck start is never written back with closedAt", async () => {
    const stuck = hcRecord("image-trust-reader", "t1");
    registry.read.mockResolvedValue(stuck);
    vi.mocked(sessionStuckStartFreesFor).mockResolvedValue(false);
    vi.mocked(isSessionClosed).mockResolvedValue(false);

    await reserve(deps, {}, "image-trust-reader");

    expect(isSessionClosed).toHaveBeenCalledExactlyOnceWith(
      stuck,
      terminals,
      deps.clock,
      false,
    );
  });

  it("passes true when the flag is on, so a stuck start frees its name and is written back with closedAt", async () => {
    const stuck = hcRecord("image-trust-reader", "t1");
    registry.read.mockResolvedValue(stuck);
    vi.mocked(sessionStuckStartFreesFor).mockResolvedValue(true);
    vi.mocked(isSessionClosed).mockResolvedValue(true);

    await reserve(deps, {}, "image-trust-reader");

    expect(isSessionClosed).toHaveBeenCalledExactlyOnceWith(
      stuck,
      terminals,
      deps.clock,
      true,
    );
    expect(registry.write).toHaveBeenCalledExactlyOnceWith({
      ...stuck,
      closedAt: "2026-01-02T03:04:05.000Z",
    });
  });
});

describe("reserve frees a name whose hc terminal is not found, as the closed check reads it", () => {
  it("writes the record back with closedAt when its terminal reads as closed, then places the session", async () => {
    const gone = hcRecord("image-trust-reader", "t9");
    registry.read.mockResolvedValue(gone);
    vi.mocked(isSessionClosed).mockResolvedValue(true);

    await expect(reserve(deps, {}, "image-trust-reader")).resolves.toEqual({
      registry: asRegistry(registry),
      cwd: "/repo",
      main: "/main",
    });
    expect(registry.write).toHaveBeenCalledExactlyOnceWith({
      ...gone,
      closedAt: "2026-01-02T03:04:05.000Z",
    });
    expect(place).toHaveBeenCalledExactlyOnceWith(
      deps,
      {},
      "image-trust-reader",
    );
  });
});

describe("reserve frees a name whose hc terminal finished or is gone, and keeps a live one blocked", () => {
  it("writes the old record back with closedAt when its terminal finished, then places the session", async () => {
    const old = hcRecord("image-trust-reader", "t1");
    registry.read.mockResolvedValue(old);
    vi.mocked(isSessionClosed).mockResolvedValue(true);

    await expect(reserve(deps, {}, "image-trust-reader")).resolves.toEqual({
      registry: asRegistry(registry),
      cwd: "/repo",
      main: "/main",
    });
    expect(isSessionClosed).toHaveBeenCalledExactlyOnceWith(
      old,
      terminals,
      deps.clock,
      false,
    );
    expect(registry.write).toHaveBeenCalledExactlyOnceWith({
      ...old,
      closedAt: "2026-01-02T03:04:05.000Z",
    });
    expect(place).toHaveBeenCalledExactlyOnceWith(
      deps,
      {},
      "image-trust-reader",
    );
  });

  it("writes the old record back with closedAt when its terminal is gone", async () => {
    const old = hcRecord("image-trust-reader", "t9");
    registry.read.mockResolvedValue(old);
    vi.mocked(isSessionClosed).mockResolvedValue(true);

    await expect(reserve(deps, {}, "image-trust-reader")).resolves.toEqual({
      registry: asRegistry(registry),
      cwd: "/repo",
      main: "/main",
    });
    expect(isSessionClosed).toHaveBeenCalledExactlyOnceWith(
      old,
      terminals,
      deps.clock,
      false,
    );
    expect(registry.write).toHaveBeenCalledExactlyOnceWith({
      ...old,
      closedAt: "2026-01-02T03:04:05.000Z",
    });
  });

  it("does not write when its terminal is live, and refuses the name with the registry's reason", async () => {
    const old = hcRecord("image-trust-reader", "t1");
    registry.read.mockResolvedValue(old);
    vi.mocked(isSessionClosed).mockResolvedValue(false);
    registry.unavailable.mockResolvedValue(
      "A session record for image-trust-reader (terminal t1) already exists and is not closed.",
    );

    await expect(reserve(deps, {}, "image-trust-reader")).resolves.toEqual({
      error:
        "A session record for image-trust-reader (terminal t1) already exists and is not closed.",
    });
    expect(isSessionClosed).toHaveBeenCalledExactlyOnceWith(
      old,
      terminals,
      deps.clock,
      false,
    );
    expect(registry.write).not.toHaveBeenCalled();
    expect(place).not.toHaveBeenCalled();
  });
});
