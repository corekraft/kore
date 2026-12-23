import { beforeEach, describe, expect, it, vi } from "vitest";
import { bundleMainRoot, type CliDeps } from "../runtime/index.js";
import { declarationOf } from "./declaration-gate.js";
import { stagedReleaseOn } from "./staged-release-flag.js";

vi.mock("../runtime/index.js", () => ({ bundleMainRoot: vi.fn() }));
vi.mock("./staged-release-flag.js", () => ({ stagedReleaseOn: vi.fn() }));

const deps = { fs: {} } as CliDeps;
const BODY = "Safety pattern: staged-release";

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(bundleMainRoot).mockResolvedValue("/main");
});

describe("declarationOf refuses staged-release while judge-staged-release is off", () => {
  it("refuses Safety pattern: staged-release, naming the flag", async () => {
    vi.mocked(stagedReleaseOn).mockResolvedValue(false);
    expect(await declarationOf(deps, BODY)).toMatchObject({
      ok: false,
      reason: expect.stringContaining("judge-staged-release"),
    });
  });

  it("says the flag turns on through harness flag activate, never by a hand edit", async () => {
    vi.mocked(stagedReleaseOn).mockResolvedValue(false);
    expect(await declarationOf(deps, BODY)).toMatchObject({
      ok: false,
      reason: expect.stringContaining("harness flag activate"),
    });
  });

  it("reads judge-staged-release from the main checkout, not the session's", async () => {
    vi.mocked(stagedReleaseOn).mockResolvedValue(false);
    await declarationOf(deps, BODY);
    expect(stagedReleaseOn).toHaveBeenCalledWith(deps.fs, "/main");
  });

  it("passes staged-release through once judge-staged-release is on", async () => {
    vi.mocked(stagedReleaseOn).mockResolvedValue(true);
    expect(await declarationOf(deps, BODY)).toMatchObject({
      ok: true,
      pattern: "staged-release",
    });
  });
});
