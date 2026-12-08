import { describe, expect, it } from "vitest";
import { run } from "../src/cli/index.js";
import { provenIdea, repository } from "../src/testing/index.js";

const VPS = "infra/environments/vps/environment.yaml";
const FLAG = "openbao";

const VPS_OVERLAY = JSON.stringify(
  {
    name: "vps",
    kubeContext: "kore-vps",
    production: true,
    features: { [FLAG]: true },
    imageInventory: "audit",
  },
  null,
  2,
);

describe("flag audit reads the vps overlay's kubeContext through the real proof lookup", () => {
  it("passes a true vps flag with a live run recorded under the kubeContext", async () => {
    const h = repository({
      [VPS]: VPS_OVERLAY,
      "docs/ideas/0001-proof.md": provenIdea({
        Flag: FLAG,
        Environment: "kore-vps",
      }),
    });
    expect(await run(["flag", "audit"], h.deps)).toBe(0);
    expect(h.out()).toMatch(/passed/);
    expect(h.err()).toBe("");
  });

  it("fails naming the flag when its only live run is under another environment", async () => {
    const h = repository({
      [VPS]: VPS_OVERLAY,
      "docs/ideas/0001-proof.md": provenIdea({
        Flag: FLAG,
        Environment: "k3d-kore-local",
      }),
    });
    expect(await run(["flag", "audit"], h.deps)).toBe(1);
    expect(h.err()).toMatch(new RegExp(FLAG));
  });
});
