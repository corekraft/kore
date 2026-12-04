import { describe, expect, it } from "vitest";
import { loopProofBrief } from "./tick-loop-brief.js";

describe("loopProofBrief", () => {
  const brief = loopProofBrief("openbao");

  it("tells the pane only to prove and report", () => {
    expect(brief).toContain("record no outcome, turn no flag on");
    expect(brief).not.toContain("outcome record");
    expect(brief).not.toContain("flag activate");
  });

  it("rehearses first, starts from a fresh profile and keeps retained data", () => {
    expect(brief).toContain("harness proof rehearse openbao");
    expect(brief).toContain("kore local down --environment local --prune");
    expect(brief).toContain("`kore local up --environment local`");
    expect(brief).toContain("Never pass `--purge-data`");
    const check = brief.indexOf("host-lease.lock");
    expect(check).toBeGreaterThan(-1);
    expect(check).toBeLessThan(brief.indexOf("kore local down"));
    expect(brief).toContain("do not prune: end with result failed");
    expect(brief).toContain("name the holder's pid");
  });

  it("asks for the report fields, and the flagged path only with provenance", () => {
    expect(brief).toContain("commit: <the full 40-character SHA");
    expect(brief).not.toContain("path: <");
    expect(loopProofBrief("openbao", true)).toContain("path: <");
  });
});
