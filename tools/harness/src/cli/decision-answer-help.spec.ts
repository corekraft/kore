import { describe, expect, it } from "vitest";
import { decisionAnswerHelp } from "./decision-answer-help.js";

describe("the decision answer help record", () => {
  it("states its purpose, when and whenNot as text", () => {
    expect(decisionAnswerHelp.purpose.trim()).not.toBe("");
    expect(decisionAnswerHelp.when.trim()).not.toBe("");
    expect(decisionAnswerHelp.whenNot.trim()).not.toBe("");
  });

  it("says the command closes a decision on approve or option X, and that a rerun posts nothing twice", () => {
    expect(decisionAnswerHelp.purpose).toMatch(/approve/);
    expect(decisionAnswerHelp.purpose).toMatch(/option X/);
    expect(decisionAnswerHelp.purpose).toMatch(/posts nothing twice/);
  });

  it("says a recorded answer the owner's latest reply does not agree with is refused, closing nothing, and is never answered afresh", () => {
    expect(decisionAnswerHelp.purpose).toMatch(
      /otherwise nothing is replayed: the recorded answer is refused, nothing closes, and the refusal names decision approve-all or a new owner reply/,
    );
    expect(decisionAnswerHelp.purpose).not.toMatch(/answered afresh/);
  });

  it("says an approve closes on the option a reading on the issue names, not always on the recommendation", () => {
    expect(decisionAnswerHelp.purpose).toMatch(
      /An approve closes the decision on its recommendation, or, when a reading on the issue names an option, on that option/,
    );
  });

  it("says a reading that names no option, or one the brief does not have, is refused with exit 1, and closes nothing", () => {
    expect(decisionAnswerHelp.purpose).toMatch(
      /A reply that names an option the brief does not have is refused, and exits 1\. So is a reading that names no option, or an option the brief does not have, when an approve or a two-way free-text reply would close on it: nothing closes, and the refusal lists the brief's options\./,
    );
  });

  it("says a reject closes the decision as not planned, affected not unblocked, and sends the direct dependents to triage", () => {
    expect(decisionAnswerHelp.purpose).toMatch(
      /reject closes the decision as not planned/,
    );
    expect(decisionAnswerHelp.purpose).toMatch(/affected, not unblocked/);
    expect(decisionAnswerHelp.purpose).toMatch(/needs-triage/);
  });

  it("does not say a tick runs it, since no tick calls the command yet", () => {
    expect(decisionAnswerHelp.when).not.toMatch(/tick/);
  });

  it("says in its when line that a hold labels a decision a one-way wait and a question pauses its default", () => {
    expect(decisionAnswerHelp.when).toMatch(
      /hold labels the decision a one-way wait/,
    );
    expect(decisionAnswerHelp.when).toMatch(/question pauses its default/);
  });

  it("says it mutates, and that --dry-run writes nothing and sets no label", () => {
    expect(decisionAnswerHelp.effects.kind).toBe("mutates");
    expect(decisionAnswerHelp.flags["dry-run"]).toMatch(/closing no issue/);
    expect(decisionAnswerHelp.flags["dry-run"]).toMatch(/setting no label/);
  });

  it("names the gh label list read that a hold or question makes, and no sentence runs into the next", () => {
    expect(decisionAnswerHelp.effects.detail).toMatch(/gh label list/);
    expect(decisionAnswerHelp.effects.detail).not.toMatch(/[a-z]\.[A-Z]/);
  });

  it("says in its effects that an approve, option or reject closes the open shape:decision issue, a reject as not planned", () => {
    expect(decisionAnswerHelp.effects.detail).toMatch(
      /approve, option or reject closes the open shape:decision issue, a reject as not planned/,
    );
  });

  it("says in its effects that an approve after a reading closes on the option it names, and a refused reply or reading closes nothing", () => {
    expect(decisionAnswerHelp.effects.detail).toMatch(
      /An approve after a reading closes on the option the reading names, and a refused reply or reading closes nothing/,
    );
  });
});

describe("the decision answer help examples and exits", () => {
  it("gives examples that start with harness decision answer and say what they show", () => {
    expect(decisionAnswerHelp.examples.length).toBeGreaterThan(0);
    for (const example of decisionAnswerHelp.examples) {
      expect(example.command.startsWith("harness decision answer")).toBe(true);
      expect(example.shows.trim()).not.toBe("");
    }
  });

  it("says the dry-run example prints a Would label line for a hold or question, and the JSON one names the labels it would add and remove", () => {
    const text = decisionAnswerHelp.examples.find(
      (example) => example.command === "harness decision answer --dry-run",
    );
    const json = decisionAnswerHelp.examples.find(
      (example) =>
        example.command === "harness decision answer --dry-run --json",
    );
    expect(text?.shows).toMatch(/a Would label line for a hold or question/);
    expect(json?.shows).toMatch(/the labels it would add and remove/);
  });

  it("says an approve-all reply, or free text with no reading after it while decision-free-text-readback is off, closes nothing, and on a paused decision lifts the pause as well as being not handled yet", () => {
    expect(decisionAnswerHelp.purpose).toMatch(
      /Any other reply \(approve all, or free text with no reading after it while decision-free-text-readback is off\) closes nothing: it is reported as not handled yet, and on a paused decision it also lifts the pause/,
    );
  });

  it("says free text closes nothing by itself: a reading after it closes a two-way decision, and a one-way one waits for an untagged approve after that reading", () => {
    expect(decisionAnswerHelp.purpose).toMatch(
      /Free text closes nothing by itself\. With decision-free-text-readback on, a free-text reply with no reading after it starts one researcher \(session spawn, role researcher, not waited for\), once per reply.*The researcher's reading \(decision post reading\) then closes a two-way decision on the option it names with read as option <X>, and a one-way decision closes only once an untagged approve follows that reading/,
    );
  });

  it("says exit 1 covers a reading that names no option or one the brief lacks, and that a refusal closes nothing", () => {
    const one = decisionAnswerHelp.exits.find((exit) => exit.code === 1);
    expect(one?.meaning).toMatch(
      /a reading that names no option or one the brief does not have/,
    );
    expect(one?.meaning).toMatch(/a refusal closes nothing/);
  });

  it("lists exits 0 and 1, each code once, with a meaning", () => {
    const codes = decisionAnswerHelp.exits.map((exit) => exit.code);
    expect(codes).toEqual([0, 1]);
    for (const exit of decisionAnswerHelp.exits) {
      expect(exit.meaning.trim()).not.toBe("");
    }
  });

  it("says exit 0 covers a hold or question that is labelled, and lists only the other replies as not handled yet", () => {
    const zero = decisionAnswerHelp.exits.find((exit) => exit.code === 0);
    expect(zero?.meaning).toMatch(/each hold or question is labelled/);
    expect(zero?.meaning).toMatch(
      /each other reply is listed as not handled yet/,
    );
  });

  it("names only related commands that exist, each as decision <command>", () => {
    expect(decisionAnswerHelp.seeAlso).toEqual([
      "decision post",
      "decision two-way-digest",
    ]);
  });
});

describe("the decision answer help's reading and overlay rules (#2259)", () => {
  it("says a reading on a paused one-way decision waits for an approve and still lifts the pause, since the owner's reply is not a question", () => {
    expect(decisionAnswerHelp.purpose).toMatch(
      /on a paused one-way decision that reading also lifts the pause, since the owner's reply is not a question/,
    );
  });

  it("says which decisions are two-way is read from the local overlay's decision-two-way-check flag, off by default, so every decision is one-way", () => {
    expect(decisionAnswerHelp.purpose).toMatch(
      /read from the local overlay's decision-two-way-check flag: with it off, the default, every decision is one-way/,
    );
  });

  it("says a malformed local overlay's decision-two-way-check flag is among its exit 1 refusals", () => {
    const one = decisionAnswerHelp.exits.find((exit) => exit.code === 1);
    expect(one?.meaning).toMatch(/decision-two-way-check flag is malformed/);
  });

  it("says a malformed local overlay's decision-free-text-readback flag is among its exit 1 refusals", () => {
    const one = decisionAnswerHelp.exits.find((exit) => exit.code === 1);
    expect(one?.meaning).toMatch(
      /decision-free-text-readback flag is malformed/,
    );
  });

  it("says in its effects that it reads the local overlay's decision-two-way-check and decision-free-text-readback flags, and no ledger", () => {
    expect(decisionAnswerHelp.effects.detail).toMatch(
      /reads the local overlay's decision-two-way-check and decision-free-text-readback flags, the repository's name/,
    );
  });

  it("says the reading rules act only with decision-free-text-readback on, and that with it off an approve closes on the recommendation and free text is not handled yet, as on main", () => {
    expect(decisionAnswerHelp.purpose).toMatch(
      /The reading rules act only with decision-free-text-readback on: with it off, the default, an approve closes on the recommendation and free text with a reading is not handled yet, as on main\./,
    );
  });

  it("lists the session registry among the reads in its effects, after the GitHub reads and before the no-ledger clause", () => {
    expect(decisionAnswerHelp.effects.detail).toMatch(
      /direct dependents from GitHub, reads the session registry for a free-text reply's researcher, and reads no ledger\./,
    );
  });

  it("says in its effects that with decision-free-text-readback off a reading changes nothing, as on main", () => {
    expect(decisionAnswerHelp.effects.detail).toMatch(
      /with decision-free-text-readback off a reading changes nothing, as on main/,
    );
  });
});

describe("decisionAnswerHelp says what a free-text reply's researcher does, and what a rerun does", () => {
  it("says a free-text reply with no reading starts one researcher, lifts a paused pause at that spawn, and a rerun finds it already spawned", () => {
    expect(decisionAnswerHelp.purpose).toMatch(/starts one researcher/);
    expect(decisionAnswerHelp.purpose).toMatch(
      /pause is lifted first, since the owner's reply is not a question/,
    );
    expect(decisionAnswerHelp.purpose).toMatch(
      /by its session name, open or closed: it reports it already spawned and starts no second researcher/,
    );
    expect(decisionAnswerHelp.purpose).toMatch(
      /researcher that closed without posting a reading is named as closed without one, so the lead can act/,
    );
  });

  it("says a researcher that cannot be spawned exits 1, and a spawned or already spawned researcher exits 0", () => {
    expect(decisionAnswerHelp.exits[0]?.meaning).toMatch(
      /listed as spawned, or as already spawned on a rerun/,
    );
    expect(decisionAnswerHelp.exits[1]?.meaning).toMatch(
      /a researcher session cannot be spawned/,
    );
  });

  it("says its effects include the researcher's session spawn and the session registry a rerun reads", () => {
    expect(decisionAnswerHelp.effects.detail).toMatch(/session spawn/);
    expect(decisionAnswerHelp.effects.detail).toMatch(/session registry/);
  });
});
