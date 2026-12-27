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

  it("says in its help that --pattern-override writes a Pattern override line above the Safety pattern line", () => {
    const open = prCommands["open"];
    expect(open?.help?.flags["pattern-override"]).toContain(
      "Pattern override:",
    );
    expect(open?.help?.flags["pattern-override"]).toContain(
      "above the Safety pattern line",
    );
  });

  it("says in its help that --expand-step none writes no Expand step line", () => {
    const open = prCommands["open"];
    expect(open?.help?.flags["expand-step"]).toContain("none");
    expect(open?.help?.flags["expand-step"]).toContain("no Expand step line");
  });

  it("says in its help that pr open runs its checks on this host while evidence-in-ci is off in the local overlay", () => {
    const detail = prCommands["open"]?.help?.effects.detail ?? "";
    expect(detail).toContain(
      "with the evidence-in-ci flag off in the local overlay, the checks run on this host as before",
    );
    expect(detail).not.toContain("off in every overlay");
  });

  it("says in its help that --idea none writes no Idea line and records none", () => {
    const open = prCommands["open"];
    expect(open?.help?.flags.idea).toContain("by number or slug");
    expect(open?.help?.flags.idea).toContain("writes no Idea line");
    expect(open?.help?.flags.idea).toContain("records none on the link");
  });
});

describe("harness pr open says what it does with a run that ran no test", () => {
  it("names the warning, and the flag that decides the status, in its exit code 0 and its effects", () => {
    const help = prCommands["open"]?.help;
    const warned = "a --run command that ran no test";
    expect(help?.exits[0]?.meaning).toContain(warned);
    expect(help?.effects.detail).toContain(warned);
    expect(help?.effects.detail).toContain(
      "the evidence-no-test-fails flag decides whether the status is then failure",
    );
  });
});
