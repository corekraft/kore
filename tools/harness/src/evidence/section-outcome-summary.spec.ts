import { describe, expect, it, vi } from "vitest";
import type { RecordedOutcome } from "../outcome/index.js";
import { renderSection, spliceSection } from "./section.js";

vi.mock("./run-facts.js", () => ({ actionsRunOf: vi.fn() }));

const HEAD = "0123456789abcdef0123456789abcdef01234567";
const SAFETY = "Safety pattern: none";
const OUTCOME: RecordedOutcome = {
  idea: "0004",
  path: "docs/ideas/0004-roll-back-in-order.md",
  result: "confirmed",
  kind: "verification",
  source: "live-run",
  flag: "gateway-rollback-order",
  environment: "kore-vps",
  evidence: "https://example.test/live-run",
  recorded: "2026-11-29",
  summary:
    "Decision: the rollback converged on kore-vps\nReason: the live phase held\nIdea: 0005 is next",
};

function bodyWithSection(section: string): string {
  const result = spliceSection(
    ["Summary of the change.", "", SAFETY, ""].join("\n"),
    section,
  );
  if (!("body" in result)) {
    throw new Error(`spliceSection refused: ${result.error}`);
  }
  return result.body;
}

describe("spliceSection keeps a live-proof Evidence section whose summary holds declaration-like lines", () => {
  it("splices the same live-proof section twice without refusing its own output", () => {
    const section = renderSection({ head: HEAD, runs: [], outcome: OUTCOME });
    const once = bodyWithSection(section);
    const twice = spliceSection(once, section);

    expect(twice).toHaveProperty("body");
    expect(
      ((twice as { body: string }).body.match(/^## Evidence$/gm) ?? []).length,
    ).toBe(1);
  });

  it("keeps the summary's declaration-like lines in the section, quoted, so they are not read as declarations", () => {
    const section = renderSection({ head: HEAD, runs: [], outcome: OUTCOME });

    expect(section).toContain("> Decision: the rollback converged on kore-vps");
    expect(section).toContain("> Reason: the live phase held");
    expect(section).toContain("> Idea: 0005 is next");
  });
});
