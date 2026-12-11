import { describe, expect, it } from "vitest";
import { run } from "../src/cli/index.js";
import { loopOwnerStopOn } from "../src/decision/index.js";
import { parseManifest } from "../src/flag/index.js";
import {
  LEDGER,
  MANIFEST,
  OVERLAY,
  activate,
  harness,
  overlay,
  provenIdea,
  repository,
} from "../src/testing/index.js";

const FLAG = "loop-owner-stop";
const IDEA = "docs/ideas/0001-proof.md";
const ACTIVATED = "2026-02-01T00:00:00.000Z";
const ONE_MINUTE_LATER = "2026-02-01T00:01:00.000Z";
const RETIRE = ["flag", "retire", FLAG, "--ledger", LEDGER];
const HARNESS_CONFIG = `${JSON.stringify({ retireSoakDays: 14 })}\n`;
const HARNESS_MANIFEST = `${JSON.stringify({
  flags: [{ name: FLAG, kind: "harness", applies: ["local"] }],
})}\n`;

type Harness = ReturnType<typeof harness>;

const at = (h: Harness, when: string) => ({
  ...h.deps,
  clock: { now: () => new Date(when), sleep: () => Promise.resolve() },
});

async function activatedRepository(
  localRule: boolean,
  manifest = HARNESS_MANIFEST,
): Promise<Harness> {
  const h = repository({
    [IDEA]: provenIdea({ Flag: FLAG }),
    [OVERLAY]: overlay({ [FLAG]: false, "flag-retire-local": localRule }),
    [MANIFEST]: manifest,
    ".claude/harness.json": HARNESS_CONFIG,
  });
  expect(await run(activate(FLAG), at(h, ACTIVATED))).toBe(0);
  return h;
}

describe("harness flag retire under the local rule", () => {
  it("retires a harness flag that local proves and activates, with no soak, and keeps its local entry so an older bundle still reads it on", async () => {
    const h = await activatedRepository(true);

    expect(await run(RETIRE, at(h, ONE_MINUTE_LATER))).toBe(0);
    expect(parseManifest(h.get(MANIFEST) ?? "")).toEqual([
      expect.objectContaining({ name: FLAG, retired: true, requires: [] }),
    ]);
    expect(JSON.parse(h.get(OVERLAY) ?? "").features[FLAG]).toBe(true);
    expect(await loopOwnerStopOn(h.fs, "/repo")).toBe(true);
  });

  it("refuses a harness flag while flag-retire-local is off, and writes nothing", async () => {
    const h = await activatedRepository(false);
    const before = h.snapshot();

    expect(await run(RETIRE, at(h, ONE_MINUTE_LATER))).toBe(1);
    expect(h.err()).toContain("only a feature flag retires");
    expect(h.snapshot()).toEqual(before);
  });
});
