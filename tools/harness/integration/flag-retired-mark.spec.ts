import { describe, expect, it } from "vitest";
import { run } from "../src/cli/index.js";
import {
  LEDGER,
  MANIFEST,
  OVERLAY,
  activate,
  harness,
  overlay,
  repository,
} from "../src/testing/index.js";

const FLAG = "loop-owner-stop";
const ACTIVATED_NOW = "2026-02-01T00:00:00.000Z";

const RETIRED_MANIFEST = `${JSON.stringify(
  {
    flags: [{ name: FLAG, kind: "harness", applies: ["local"], retired: true }],
  },
  null,
  2,
)}\n`;

type Harness = ReturnType<typeof harness>;

const at = (h: Harness, when: string) => ({
  ...h.deps,
  clock: { now: () => new Date(when), sleep: () => Promise.resolve() },
});

function retiredRepository(): Harness {
  return repository({
    [OVERLAY]: overlay({ [FLAG]: true }),
    [MANIFEST]: RETIRED_MANIFEST,
  });
}

describe("flag activate on a retired flag", () => {
  it("refuses it, says the flag is retired, and changes nothing", async () => {
    const h = retiredRepository();
    const before = h.snapshot();

    expect(await run(activate(FLAG), at(h, ACTIVATED_NOW))).toBe(1);
    expect(h.err()).toContain(`${FLAG} is retired`);
    expect(h.snapshot()).toEqual(before);
    expect(h.get(LEDGER)).toBeUndefined();
  });
});

describe("flag progress on a retired flag", () => {
  it("leaves the retired flag out of the report", async () => {
    const h = retiredRepository();

    expect(
      await run(
        ["flag", "progress", "--environment", "local"],
        at(h, ACTIVATED_NOW),
      ),
    ).toBe(0);
    expect(h.out()).not.toContain(FLAG);
  });
});
