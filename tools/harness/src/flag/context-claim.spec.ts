import { describe, expect, it } from "vitest";
import { overlaysClaiming } from "./context-claim.js";

const LOCAL = { environment: "local", kubeContext: "k3d-kore-local" };
const VPS = { environment: "vps", kubeContext: "kore-vps" };

describe("overlaysClaiming says which overlays a recorded environment name belongs to", () => {
  it("gives the one overlay that sets the name as its kubeContext", () => {
    expect(overlaysClaiming("kore-vps", [LOCAL, VPS])).toEqual([VPS]);
  });

  it("lets an overlay's own name win over another overlay's kubeContext", () => {
    const claiming = { environment: "vps", kubeContext: "local" };
    expect(overlaysClaiming("local", [LOCAL, claiming])).toEqual([LOCAL]);
  });

  it("gives every overlay that shares the kubeContext, so the name has no single owner", () => {
    const copy = { environment: "vps-copy", kubeContext: "kore-vps" };
    expect(overlaysClaiming("kore-vps", [VPS, copy])).toEqual([VPS, copy]);
  });

  it("gives none for a name that no overlay has", () => {
    expect(overlaysClaiming("nope", [LOCAL, VPS])).toEqual([]);
  });
});
