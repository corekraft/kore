import { beforeEach, describe, expect, it, vi } from "vitest";
import { FlagError, readOverlay } from "../flag/index.js";
import type { CliDeps } from "../runtime/index.js";
import {
  DEPENDENCY_STORE_FLAG,
  dependencyStoreOn,
} from "./dependency-store-flag.js";

vi.mock("../flag/index.js", async (original) => ({
  ...(await original<typeof import("../flag/index.js")>()),
  readOverlay: vi.fn(),
}));

const stderr = vi.fn<(text: string) => void>();
const deps = { fs: {}, stderr } as unknown as CliDeps;

const overlay = (features: Record<string, boolean>) => ({
  environment: "local",
  path: "p",
  text: "",
  features,
});

beforeEach(() => {
  vi.resetAllMocks();
});

describe("dependencyStoreOn reads the worktree-dependency-store flag from the main checkout's local overlay", () => {
  it("is on when the local overlay turns it on", async () => {
    vi.mocked(readOverlay).mockResolvedValue(
      overlay({ "worktree-dependency-store": true }),
    );
    expect(await dependencyStoreOn(deps, "/main")).toBe(true);
    expect(readOverlay).toHaveBeenCalledWith(deps.fs, "/main", "local");
    expect(DEPENDENCY_STORE_FLAG).toBe("worktree-dependency-store");
  });

  it("is off when the overlay has it off or does not name it", async () => {
    vi.mocked(readOverlay).mockResolvedValue(overlay({}));
    expect(await dependencyStoreOn(deps, "/main")).toBe(false);
    expect(stderr).not.toHaveBeenCalled();
  });

  it("is off, with a warning that names the cause, when the overlay cannot be read, so the spawn still runs npm ci", async () => {
    vi.mocked(readOverlay).mockRejectedValue(new FlagError("bad overlay"));
    expect(await dependencyStoreOn(deps, "/main")).toBe(false);
    expect(stderr).toHaveBeenCalledWith(
      "worktree-dependency-store was not read, so the spawn runs npm ci: bad overlay. Fix the local overlay to use the dependency store.\n",
    );
  });

  it("rethrows an unexpected error", async () => {
    vi.mocked(readOverlay).mockRejectedValue(new TypeError("bug"));
    await expect(dependencyStoreOn(deps, "/main")).rejects.toThrow("bug");
  });
});
