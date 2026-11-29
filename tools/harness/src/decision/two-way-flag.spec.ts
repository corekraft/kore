import { describe, expect, it, vi } from "vitest";
import { environments, FlagError, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";
import { decisionTwoWayCheckOn, TWO_WAY_FLAG } from "./two-way-flag.js";

vi.mock("../flag/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flag/index.js")>()),
  environments: vi.fn(),
  readOverlay: vi.fn(),
}));

const fs = {} as FileSystem;

describe("decisionTwoWayCheckOn", () => {
  it("names the harness flag decision-two-way-check", () => {
    expect(TWO_WAY_FLAG).toBe("decision-two-way-check");
  });

  it("is on only when the local overlay sets decision-two-way-check to true", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue({
      features: { "decision-two-way-check": true },
    } as never);

    expect(await decisionTwoWayCheckOn(fs, "/repo")).toBe(true);
    expect(readOverlay).toHaveBeenCalledWith(fs, "/repo", "local");
  });

  it.each([
    ["false", { "decision-two-way-check": false }],
    ["absent", {}],
    ["a truthy non-boolean", { "decision-two-way-check": "yes" }],
    ["set on the advisor flag instead", { "decision-advisor": true }],
  ])("is off when the flag is %s", async (_name, features) => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue({ features } as never);

    expect(await decisionTwoWayCheckOn(fs, "/repo")).toBe(false);
  });

  it("is off, and reads no overlay, when there is no local environment", async () => {
    vi.mocked(environments).mockResolvedValue(["managed-example"]);
    vi.mocked(readOverlay).mockClear();

    expect(await decisionTwoWayCheckOn(fs, "/repo")).toBe(false);
    expect(readOverlay).not.toHaveBeenCalled();
  });

  it("throws a FlagError, rather than reading the flag as off, when the local overlay is malformed", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockRejectedValue(
      new FlagError("the local overlay is malformed"),
    );

    await expect(decisionTwoWayCheckOn(fs, "/repo")).rejects.toBeInstanceOf(
      FlagError,
    );
  });
});
