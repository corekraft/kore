import { describe, expect, it } from "vitest";
import { run } from "../../../src/cli/index.js";
import { testHarness } from "../../../src/testing/index.js";

describe("the panes verbs that the agent-panes wrapper calls", () => {
  it("lists stop and restart under the panes domain", async () => {
    const h = testHarness();
    expect(await run(["panes", "--help"], h.deps)).toBe(0);
    expect(h.out()).toMatch(/^ {2}harness panes stop\s/m);
    expect(h.out()).toMatch(/^ {2}harness panes restart\s/m);
    expect(h.err()).toBe("");
  });

  it.each(["stop", "restart"])(
    "prints the help of the %s verb and exits 0",
    async (verb) => {
      const h = testHarness();
      expect(await run(["panes", verb, "--help"], h.deps)).toBe(0);
      expect(h.out().length).toBeGreaterThan(0);
      expect(h.err()).toBe("");
    },
  );

  it("refuses any other verb, names it, and lists stop and restart", async () => {
    const h = testHarness();
    expect(await run(["panes", "nope"], h.deps)).toBe(2);
    expect(h.err()).toContain('Unknown command "nope" for domain "panes"');
    expect(h.err()).toContain("stop");
    expect(h.err()).toContain("restart");
    expect(h.out()).toBe("");
  });
});
