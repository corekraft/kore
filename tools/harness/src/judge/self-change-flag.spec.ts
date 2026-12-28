import { describe, expect, it, vi } from "vitest";
import { environments, FlagError, readOverlay } from "../flag/index.js";
import { JudgeError } from "./errors.js";
import {
  lightPathOn,
  localFlagOn,
  loopSelfChangeOn,
} from "./self-change-flag.js";

vi.mock("../flag/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flag/index.js")>()),
  environments: vi.fn(),
  readOverlay: vi.fn(),
}));

const fs = {} as Parameters<typeof loopSelfChangeOn>[0];

function overlay(features: Record<string, boolean>) {
  vi.mocked(environments).mockResolvedValue(["local"]);
  vi.mocked(readOverlay).mockResolvedValue({ features } as never);
}

describe("the loop-self-change flag", () => {
  it("is on only when the local overlay sets it true", async () => {
    overlay({ "loop-self-change": true });
    expect(await loopSelfChangeOn(fs, "/main")).toBe(true);
  });

  it("is off when the local overlay does not set it", async () => {
    overlay({});
    expect(await loopSelfChangeOn(fs, "/main")).toBe(false);
  });

  it("is off when there is no local environment", async () => {
    vi.mocked(environments).mockResolvedValue([]);
    expect(await loopSelfChangeOn(fs, "/main")).toBe(false);
  });

  it("refuses an overlay it cannot read as the judge's own refusal", async () => {
    vi.mocked(environments).mockRejectedValue(new FlagError("bad overlay"));
    await expect(loopSelfChangeOn(fs, "/main")).rejects.toThrow(JudgeError);
  });
});

describe("the light-path flag", () => {
  it("is on only when the local overlay sets it true", async () => {
    overlay({ "light-path": true });
    expect(await lightPathOn(fs, "/main")).toBe(true);
  });

  it("is off when the local overlay does not set it", async () => {
    overlay({ "loop-self-change": true });
    expect(await lightPathOn(fs, "/main")).toBe(false);
  });
});

describe("a local overlay flag", () => {
  it("is read by the name it is given", async () => {
    overlay({ "a-flag": true });
    expect(await localFlagOn(fs, "/main", "a-flag")).toBe(true);
    expect(await localFlagOn(fs, "/main", "another")).toBe(false);
  });

  it("names the path, the code and the fix of an overlay file that cannot be read", async () => {
    overlay({});
    vi.mocked(readOverlay).mockRejectedValue(
      Object.assign(new Error("EACCES: permission denied"), { code: "EACCES" }),
    );

    await expect(localFlagOn(fs, "/main", "a-flag")).rejects.toThrow(
      "The a-flag flag cannot be read: /main/infra/environments/local/environment.yaml cannot be read (EACCES). Restore infra/environments/local/environment.yaml in the main checkout to its last readable version, then rerun the command.",
    );
  });

  it("rethrows an error that is neither a flag error nor a file error", async () => {
    overlay({});
    const bug = new TypeError("the overlay is not an object");
    vi.mocked(readOverlay).mockRejectedValue(bug);

    await expect(localFlagOn(fs, "/main", "a-flag")).rejects.toBe(bug);
  });

  it("names the flag it could not read", async () => {
    vi.mocked(environments).mockRejectedValue(new FlagError("bad overlay"));
    await expect(localFlagOn(fs, "/main", "a-flag")).rejects.toThrow(
      "The a-flag flag cannot be read from the local overlay: bad overlay. Restore infra/environments/local/environment.yaml in the main checkout to its last readable version, then rerun the command.",
    );
  });
});
