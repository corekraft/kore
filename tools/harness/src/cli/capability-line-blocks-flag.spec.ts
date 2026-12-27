import { describe, expect, it, vi } from "vitest";
import { FlagError } from "../flag/index.js";
import type { CommandContext, FileSystem } from "../runtime/index.js";
import {
  CAPABILITY_LINE_BLOCKS_FLAG,
  capabilityLineBlocksOn,
} from "./capability-line-blocks-flag.js";

const ROOT = "/repo";
const OVERLAY = `${ROOT}/infra/environments/local/environment.yaml`;

function overlayFs(read: () => Promise<string>): FileSystem {
  return {
    readdir: () => Promise.resolve(["local"]),
    exists: () => Promise.resolve(true),
    readFile: (path: string) => {
      expect(path).toBe(OVERLAY);
      return read();
    },
  } as unknown as FileSystem;
}

function contextWith(fs: FileSystem) {
  const stderr = vi.fn<(text: string) => void>();
  const context = {
    options: {},
    json: false,
    deps: {
      root: () => Promise.resolve(ROOT),
      fs,
      stderr,
      cwd: ROOT,
      env: {},
    },
  } as unknown as CommandContext;
  return { context, stderr };
}

function overlayWith(features: Record<string, boolean>) {
  return overlayFs(() =>
    Promise.resolve(JSON.stringify({ name: "local", features })),
  );
}

describe("capabilityLineBlocksOn reads the capability-line-blocks flag", () => {
  it("names the flag capability-line-blocks", () => {
    expect(CAPABILITY_LINE_BLOCKS_FLAG).toBe("capability-line-blocks");
  });

  it("is on when the local overlay turns capability-line-blocks on", async () => {
    const { context, stderr } = contextWith(
      overlayWith({ "capability-line-blocks": true }),
    );
    expect(await capabilityLineBlocksOn(context)).toBe(true);
    expect(stderr).not.toHaveBeenCalled();
  });

  it("is off when the local overlay turns capability-line-blocks off", async () => {
    const { context, stderr } = contextWith(
      overlayWith({ "capability-line-blocks": false }),
    );
    expect(await capabilityLineBlocksOn(context)).toBe(false);
    expect(stderr).not.toHaveBeenCalled();
  });

  it("is off, with a warning that names the cause, when the overlay cannot be read", async () => {
    const { context, stderr } = contextWith(
      overlayFs(() => Promise.reject(new FlagError("bad overlay"))),
    );
    expect(await capabilityLineBlocksOn(context)).toBe(false);
    expect(stderr).toHaveBeenCalledWith(
      "capability-line-blocks was not read, so the Capability line check does not block: bad overlay. Fix the local overlay to use it.\n",
    );
  });

  it("rethrows an unexpected error", async () => {
    const { context } = contextWith(
      overlayFs(() => Promise.reject(new TypeError("bug"))),
    );
    await expect(capabilityLineBlocksOn(context)).rejects.toThrow("bug");
  });
});
