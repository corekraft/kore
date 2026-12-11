import { describe, expect, it } from "vitest";
import { decisionDefaultHelp } from "./decision-default-help.js";

describe("the decision default help record", () => {
  it("names the money screen that keeps a held brief with the owner, so the advisor takes no action on it", () => {
    expect(decisionDefaultHelp.purpose).toMatch(
      /money screen \(decision\/money-screen\.ts\)/,
    );
    expect(decisionDefaultHelp.purpose).toMatch(/takes no advisor action/);
  });

  it("states its purpose, when and whenNot as text", () => {
    expect(decisionDefaultHelp.purpose.trim()).not.toBe("");
    expect(decisionDefaultHelp.when.trim()).not.toBe("");
    expect(decisionDefaultHelp.whenNot.trim()).not.toBe("");
  });

  it("says it acts only when decision-default-on-silence and decision-two-way-check are both on, and audits otherwise", () => {
    expect(decisionDefaultHelp.purpose).toMatch(
      /only when decision-default-on-silence and decision-two-way-check are both on/,
    );
    expect(decisionDefaultHelp.purpose).toMatch(/With either off it audits/);
  });

  it("says either pause label, decision:paused or paused, holds the default", () => {
    expect(decisionDefaultHelp.purpose).toMatch(
      /Either label holds the default: a decision labelled decision:paused or paused is not due, so nothing is posted, recorded, closed or relabelled on it/,
    );
  });

  it("says it never activates a flag, merges a pull request or dispatches a workflow", () => {
    expect(decisionDefaultHelp.purpose).toMatch(
      /never activates a flag, merges a pull request or dispatches a workflow/,
    );
    expect(decisionDefaultHelp.effects.detail).toMatch(
      /no flag, pull request or workflow is touched/,
    );
  });

  it("describes --dry-run as deciding and printing and writing nothing", () => {
    expect(decisionDefaultHelp.flags["dry-run"]).toMatch(/writes nothing/);
  });

  it("gives examples that start with harness decision default and say what they show", () => {
    expect(decisionDefaultHelp.examples.length).toBeGreaterThan(0);
    for (const example of decisionDefaultHelp.examples) {
      expect(example.command.startsWith("harness decision default")).toBe(true);
      expect(example.shows.trim()).not.toBe("");
    }
  });

  it("names exit 0 for a decided run and exit 1 for a refusal or a failed step", () => {
    expect(decisionDefaultHelp.exits.map((exit) => exit.code)).toEqual([0, 1]);
    expect(decisionDefaultHelp.exits[1]?.meaning).toMatch(
      /decision-two-way-check flag is malformed/,
    );
  });

  it("does not say a tick runs it, since no tick calls the command yet", () => {
    expect(decisionDefaultHelp.when).not.toMatch(/tick/);
    expect(decisionDefaultHelp.purpose).not.toMatch(/the tick/);
  });

  it("says loop-owner-stop is read from the main checkout, and that a missing one exits 1 even with the flag off", () => {
    expect(decisionDefaultHelp.purpose).toContain(
      "With loop-owner-stop on in the main checkout's local overlay",
    );
    expect(decisionDefaultHelp.exits[1]?.meaning).toContain(
      "the main checkout cannot be found from the harness bundle's location (with loop-owner-stop on or off)",
    );
  });
});

describe("the decision default help names the counter-arguments and the dated wait", () => {
  it("names the counter-arguments the money screen reads, and the flag that puts the default path under it", () => {
    expect(decisionDefaultHelp.purpose).toMatch(
      /strongest counter-argument of each counted challenger verdict/,
    );
    expect(decisionDefaultHelp.purpose).toMatch(
      /decision-default-money-screen flag, off by default/,
    );
  });

  it("names the zero-cost release flag, off by default, and says a grouped amount or a thing to buy stays held", () => {
    expect(decisionDefaultHelp.purpose).toMatch(
      /decision-money-screen-zero-cost flag on \(off by default\), the money screen releases a brief whose only cost is zero/,
    );
    expect(decisionDefaultHelp.purpose).toContain(
      "a grouped amount or a thing to buy stays held either way",
    );
    expect(decisionDefaultHelp.purpose).toContain(
      "keep the old rule. With either advisor flag on",
    );
  });

  it("says a held no-default brief and a held brief in doubt both take no advisor action", () => {
    expect(decisionDefaultHelp.purpose).toContain(
      "With either advisor flag on, a no-default brief or a brief in doubt that the screen holds takes no advisor action",
    );
  });

  it("says a money hold is recorded as an owner route with the money-screen signal", () => {
    expect(decisionDefaultHelp.effects.detail).toContain(
      "It records one decision.routed event, to the owner with the money-screen signal, for each decision it hands over on the money screen; a dated decision whose route is already one-way records none",
    );
  });

  it("says a dated brief labelled decision:one-way-wait waits and takes no default while the screen is on", () => {
    expect(decisionDefaultHelp.purpose).toMatch(
      /dated brief labelled decision:one-way-wait waits, with the reason that it takes no default/,
    );
  });
});

describe("the decision default help names the money-only keep rule", () => {
  it("says what the owner keeps with decision-keep-money-only on", () => {
    expect(decisionDefaultHelp.purpose).toContain(
      "only for a hard limit, a secret path, the external-and-spend words, a charter file or the money screen",
    );
  });
});
