import { describe, expect, it } from "vitest";
import { run } from "../src/cli/index.js";
import {
  MANIFEST,
  OVERLAY,
  activate,
  overlay,
  repository,
} from "../src/testing/index.js";

const VPS = "infra/environments/vps/environment.yaml";
const RECORDS = "infra/activations.yaml";
const SWITCH = "flag-activate-measurement";
const FLAG = "review-delta";

function manifest(kind: string, name = FLAG): string {
  return `${JSON.stringify({ flags: [{ name, kind, applies: ["local"] }] }, null, 2)}\n`;
}

describe("harness flag activate measures a flag in local while the switch is on", () => {
  it.each([["harness"], ["feature"]])(
    "turns a declared %s flag on under the measurement proof",
    async (kind) => {
      const h = repository({
        [OVERLAY]: overlay({ [SWITCH]: true, [FLAG]: false }),
        [MANIFEST]: manifest(kind),
      });
      expect(await run(activate(FLAG), h.deps)).toBe(0);
      expect(JSON.parse(h.get(OVERLAY) ?? "").features).toEqual({
        [SWITCH]: true,
        [FLAG]: true,
      });
      expect(JSON.parse(h.get(RECORDS) ?? "").activations).toEqual([
        expect.objectContaining({
          flag: FLAG,
          environment: "local",
          proof: "measurement",
        }),
      ]);
    },
  );

  it("refuses a flag the manifest does not declare, and changes no file", async () => {
    const h = repository({
      [OVERLAY]: overlay({ [SWITCH]: true, [FLAG]: false, undeclared: false }),
      [MANIFEST]: manifest("harness"),
    });
    const before = h.snapshot();
    expect(await run(activate("undeclared"), h.deps)).toBe(1);
    expect(h.err()).toMatch(/no verification outcome/i);
    expect(h.snapshot()).toEqual(before);
  });

  it("refuses the same flag in vps, where no measurement applies, and changes no file", async () => {
    const h = repository({
      [OVERLAY]: overlay({ [SWITCH]: true, [FLAG]: false }),
      [MANIFEST]: manifest("harness"),
      [VPS]: overlay({ [FLAG]: false }, "vps"),
    });
    const before = h.snapshot();
    expect(await run(activate(FLAG, "vps"), h.deps)).toBe(1);
    expect(h.err()).toMatch(/no verification outcome|no live run/i);
    expect(h.snapshot()).toEqual(before);
  });
});
