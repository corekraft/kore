import { describe, expect, it } from "vitest";
import { run } from "../src/cli/index.js";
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

const HARNESS_MANIFEST = `${JSON.stringify(
  {
    flags: [{ name: FLAG, kind: "harness", applies: ["local"] }],
  },
  null,
  2,
)}\n`;

const HARNESS_CONFIG = `${JSON.stringify({ retireSoakDays: 14 }, null, 2)}\n`;

type Harness = ReturnType<typeof harness>;

const at = (h: Harness, when: string) => ({
  ...h.deps,
  clock: { now: () => new Date(when), sleep: () => Promise.resolve() },
});

async function activatedRepository(localRule: boolean): Promise<Harness> {
  const h = repository({
    [IDEA]: provenIdea({ Flag: FLAG }),
    [OVERLAY]: overlay({ [FLAG]: false, "flag-retire-local": localRule }),
    [MANIFEST]: HARNESS_MANIFEST,
    ".claude/harness.json": HARNESS_CONFIG,
  });
  expect(await run(activate(FLAG), at(h, ACTIVATED))).toBe(0);
  return h;
}

describe("harness flag retire under the local rule", () => {
  it("retires a harness flag that local proves and activates, with no soak", async () => {
    const h = await activatedRepository(true);

    expect(await run(RETIRE, at(h, ONE_MINUTE_LATER))).toBe(0);
    const manifest = JSON.parse(h.get(MANIFEST) ?? "") as {
      flags: { name: string; retired?: boolean; requires?: string[] }[];
    };
    expect(manifest.flags).toEqual([
      { name: FLAG, kind: "harness", applies: ["local"], retired: true },
    ]);
  });

  it("keeps the local entry as true, so an older harness bundle still reads the flag on", async () => {
    const h = await activatedRepository(true);

    expect(await run(RETIRE, at(h, ONE_MINUTE_LATER))).toBe(0);
    const features = (
      JSON.parse(h.get(OVERLAY) ?? "") as {
        features: Record<string, boolean>;
      }
    ).features;
    expect(features[FLAG]).toBe(true);
  });

  it("refuses the harness flag while flag-retire-local is off, and writes nothing", async () => {
    const h = await activatedRepository(false);
    const before = h.snapshot();

    expect(await run(RETIRE, at(h, ONE_MINUTE_LATER))).toBe(1);
    expect(h.err()).toContain("only a feature flag retires");
    expect(h.snapshot()).toEqual(before);
  });
});
