import { beforeEach, describe, expect, it, vi } from "vitest";
import { overlaysClaiming } from "./context-claim.js";
import { outcomeEnvironments } from "./outcome-environments.js";

vi.mock("./context-claim.js");

const VPS = { environment: "vps", kubeContext: "kore-vps" };
const LOCAL = { environment: "local", kubeContext: "k3d-kore-local" };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(overlaysClaiming).mockReturnValue([VPS]);
});

describe("outcomeEnvironments", () => {
  it("names an overlay by its own name and the kubeContext only it claims", () => {
    expect(outcomeEnvironments(VPS, [LOCAL, VPS])).toEqual(["vps", "kore-vps"]);
    expect(overlaysClaiming).toHaveBeenCalledWith("kore-vps", [LOCAL, VPS]);
  });

  it("adds no name when a different overlay has the kubeContext as its name", () => {
    vi.mocked(overlaysClaiming).mockReturnValue([LOCAL]);
    const overlay = { environment: "vps", kubeContext: "local" };
    expect(outcomeEnvironments(overlay, [LOCAL, overlay])).toEqual(["vps"]);
  });

  it("adds no name when another overlay sets the same kubeContext", () => {
    const copy = { environment: "vps-copy", kubeContext: "kore-vps" };
    vi.mocked(overlaysClaiming).mockReturnValue([VPS, copy]);
    expect(outcomeEnvironments(VPS, [VPS, copy])).toEqual(["vps"]);
  });

  it("adds no name for the unset text REQUIRED, even when one overlay claims it", () => {
    const overlay = {
      environment: "managed-example",
      kubeContext: "REQUIRED",
    };
    vi.mocked(overlaysClaiming).mockReturnValue([overlay]);
    expect(outcomeEnvironments(overlay, [overlay])).toEqual([
      "managed-example",
    ]);
  });

  it.each([
    ["no kubeContext", { environment: "vps" }],
    ["an empty kubeContext", { environment: "vps", kubeContext: "" }],
  ])("adds no name for %s, so no outcome matches an unset name", (_, bare) => {
    expect(outcomeEnvironments(bare, [bare])).toEqual(["vps"]);
  });
});
