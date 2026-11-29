// The judge-evidence checklist item end to end (ADR 0195, #2206): in audit it never changes the
// verdict, and each would-refuse and each would-pass with evidence missing is a ledger event.
import { describe, expect, it } from "vitest";
import {
  EVIDENCE_SECTION,
  HEAD_SHA,
  INVENTORY,
  LEDGER,
  inventoryWith,
  precheck,
  report,
  scenario,
} from "./judge-support.js";

const events = (ledger: string | undefined, kind: string) =>
  (ledger ?? "")
    .split("\n")
    .filter((l) => l.includes(`"kind":"${kind}"`))
    .map((l) => JSON.parse(l) as Record<string, unknown>);

describe("judge-evidence in audit", () => {
  it("passes a PR whose evidence holds, with the item passing and no evidence event", async () => {
    const h = scenario();
    expect(await precheck(h)).toBe(0);
    expect(report(h)).toMatchObject({ ok: true, audited: [] });
    expect(report(h)["checklist"]).toContainEqual({
      item: "evidence",
      rule: "judge-evidence",
      mode: "audit",
      result: "pass",
    });
    expect(events(h.files.get(LEDGER), "evidence.would-refuse")).toEqual([]);
  });

  it("leaves the verdict ready when the evidence is missing, and writes the would-refuse and the would-pass-missing", async () => {
    const h = scenario({ evidence: false });
    expect(await precheck(h)).toBe(0);
    expect(report(h)).toMatchObject({
      ok: true,
      audited: [{ item: "evidence", mode: "audit", result: "fail" }],
    });
    const ledger = h.files.get(LEDGER);
    expect(events(ledger, "evidence.would-refuse")).toMatchObject([
      { number: 42, head: HEAD_SHA, label: "evidence-missing" },
    ]);
    expect(events(ledger, "evidence.would-pass-missing")).toMatchObject([
      { number: 42, head: HEAD_SHA, label: "evidence-missing" },
    ]);
  });

  it("writes each event once when the precheck is rerun at the same head", async () => {
    const h = scenario({ evidence: false });
    await precheck(h);
    await precheck(h);
    const ledger = h.files.get(LEDGER);
    expect(events(ledger, "evidence.would-refuse")).toHaveLength(1);
    expect(events(ledger, "evidence.would-pass-missing")).toHaveLength(1);
  });

  it("writes a would-refuse for a section with no diagram, and no would-pass-missing, since the evidence is there", async () => {
    const section = EVIDENCE_SECTION.replace(
      /```mermaid[\s\S]*?```/,
      "Skipped: this profile needs no diagram, and none was given (ADR 0195).",
    );
    const h = scenario({ section });
    expect(await precheck(h)).toBe(0);
    const ledger = h.files.get(LEDGER);
    expect(events(ledger, "evidence.would-refuse")).toMatchObject([
      { label: "evidence-profile" },
    ]);
    expect(events(ledger, "evidence.would-pass-missing")).toEqual([]);
  });

  it("sends the change back once a person turns the item to enforce", async () => {
    const h = scenario({
      evidence: false,
      files: { [INVENTORY]: inventoryWith({ evidence: "enforce" }) },
    });
    expect(await precheck(h)).toBe(1);
    expect(report(h)).toMatchObject({ ok: false, audited: [] });
  });
});
