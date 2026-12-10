import { describe, expect, it } from "vitest";
import { prCommands } from "./pr-commands.js";

describe("harness pr open is declared as a mutating command", () => {
  it("documents its options, --body-file and the pr.linked event in its help", () => {
    const open = prCommands["open"];
    expect(open?.help?.effects.kind).toBe("mutates");
    expect(open?.help?.flags["body-file"]).toContain("--body");
    expect(open?.help?.effects.detail).toContain("pr.linked");
    expect(Object.keys(open?.options ?? {}).sort()).toEqual([
      "base",
      "body",
      "body-file",
      "closes",
      "dry-run",
      "expand-step",
      "head",
      "idea",
      "issue",
      "pattern",
      "pattern-override",
      "reason",
      "run",
      "title",
    ]);
  });

  it("says in its help what --pattern-override does, and that a ticket mismatch is refused without it", () => {
    const open = prCommands["open"];
    expect(open?.help?.flags["pattern-override"]).toContain(
      "Pattern override:",
    );
    expect(open?.help?.flags.pattern).toContain("--pattern-override");
    expect(open?.help?.exits?.[1]?.meaning).toContain("--pattern-override");
  });

  it("says in its help that --expand-step none writes no Expand step line", () => {
    const open = prCommands["open"];
    expect(open?.help?.flags["expand-step"]).toContain("none");
    expect(open?.help?.flags["expand-step"]).toContain("no Expand step line");
  });

  it("says in its help that --idea none writes no Idea line and records none", () => {
    const open = prCommands["open"];
    expect(open?.help?.flags.idea).toContain("by number or slug");
    expect(open?.help?.flags.idea).toContain("writes no Idea line");
    expect(open?.help?.flags.idea).toContain("records none on the link");
  });
});
