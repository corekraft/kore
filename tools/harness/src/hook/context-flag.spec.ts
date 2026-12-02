import { beforeEach, describe, expect, it, vi } from "vitest";
import { environments, readOverlay } from "../flag/index.js";
import type { CliDeps, FileSystem } from "../runtime/index.js";
import { realContextDeps } from "./context-deps.js";

vi.mock("../flag/index.js", () => ({
  environments: vi.fn(),
  readOverlay: vi.fn(),
}));
vi.mock("../plan/index.js", () => ({ readPlans: vi.fn() }));
vi.mock("./retro-scan.js", () => ({ windowStart: vi.fn() }));

const ROOT = "/repo";
const FS = {} as FileSystem;
const CLI = { fs: FS, env: {} } as unknown as CliDeps;

const overlay = (
  features: Record<string, boolean>,
): Awaited<ReturnType<typeof readOverlay>> => ({
  environment: "local",
  path: "infra/environments/local/environment.yaml",
  text: "",
  features,
});

beforeEach(() => {
  vi.mocked(environments).mockResolvedValue(["local"]);
});

describe("context deps: pane-result-summary flag", () => {
  it("reads the local overlay, and is on when it turns the flag on", async () => {
    vi.mocked(readOverlay).mockResolvedValue(
      overlay({ "pane-result-summary": true }),
    );

    expect(await realContextDeps(CLI, ROOT).paneResultSummaryOn()).toBe(true);
    expect(vi.mocked(readOverlay).mock.calls).toEqual([[FS, ROOT, "local"]]);
  });

  it("is off when the local overlay leaves the flag false", async () => {
    vi.mocked(readOverlay).mockResolvedValue(
      overlay({ "pane-result-summary": false }),
    );

    expect(await realContextDeps(CLI, ROOT).paneResultSummaryOn()).toBe(false);
  });

  it("is off when no local overlay exists, and reads none", async () => {
    vi.mocked(environments).mockResolvedValue([]);

    expect(await realContextDeps(CLI, ROOT).paneResultSummaryOn()).toBe(false);
    expect(readOverlay).not.toHaveBeenCalled();
  });
});

describe("context deps: main-session-wait flag", () => {
  it("reads the local overlay, and is on when it turns the flag on", async () => {
    vi.mocked(readOverlay).mockResolvedValue(
      overlay({ "main-session-wait": true }),
    );

    expect(await realContextDeps(CLI, ROOT).mainSessionWaitOn()).toBe(true);
    expect(vi.mocked(readOverlay)).toHaveBeenLastCalledWith(FS, ROOT, "local");
  });

  it("is off when the local overlay leaves the flag false", async () => {
    vi.mocked(readOverlay).mockResolvedValue(
      overlay({ "main-session-wait": false }),
    );

    expect(await realContextDeps(CLI, ROOT).mainSessionWaitOn()).toBe(false);
  });

  it("is off when no local overlay exists, and reads none", async () => {
    vi.mocked(environments).mockResolvedValue([]);

    expect(await realContextDeps(CLI, ROOT).mainSessionWaitOn()).toBe(false);
    expect(readOverlay).not.toHaveBeenCalled();
  });
});

describe("context deps: signed-main-sends flag", () => {
  it("reads the local overlay, and is on when it turns the flag on", async () => {
    vi.mocked(readOverlay).mockResolvedValue(
      overlay({ "signed-main-sends": true }),
    );

    expect(await realContextDeps(CLI, ROOT).signedMainSendsOn()).toBe(true);
    expect(vi.mocked(readOverlay)).toHaveBeenLastCalledWith(FS, ROOT, "local");
  });

  it("is off when the local overlay leaves the flag false", async () => {
    vi.mocked(readOverlay).mockResolvedValue(
      overlay({ "signed-main-sends": false }),
    );

    expect(await realContextDeps(CLI, ROOT).signedMainSendsOn()).toBe(false);
  });
});
