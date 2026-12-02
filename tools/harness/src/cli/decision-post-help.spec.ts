import { describe, expect, it } from "vitest";
import { postHelp } from "./decision-post-help.js";

// The post help record is data. These tests pin what it must say: that the sender and the model come
// from the spawn environment and not the text, its operand, its exits, and that the ledger is append-only.

describe("the decision post help record", () => {
  it("states its purpose, when and whenNot as text", () => {
    expect(postHelp.purpose.trim()).not.toBe("");
    expect(postHelp.when.trim()).not.toBe("");
    expect(postHelp.whenNot.trim()).not.toBe("");
  });

  it("says the sender line and the model come from the spawn environment, never the text", () => {
    expect(postHelp.purpose).toContain("KORE_ROLE");
    expect(postHelp.purpose).toContain("KORE_AGENT");
    expect(postHelp.purpose).toContain("KORE_MODEL");
    expect(postHelp.purpose).toMatch(/never from the text/);
  });

  it("names its operands, brief, verdict and reading, and says any other is refused", () => {
    expect(postHelp.operand).toContain("brief");
    expect(postHelp.operand).toContain("verdict");
    expect(postHelp.operand).toContain("reading");
    expect(postHelp.operand).toMatch(/refused/);
  });

  it("gives examples that start with harness decision post and say what they show", () => {
    expect(postHelp.examples.length).toBeGreaterThan(0);
    for (const example of postHelp.examples) {
      expect(example.command.startsWith("harness decision post ")).toBe(true);
      expect(example.shows.trim()).not.toBe("");
    }
  });

  it("lists exit 0 and exit 2 for the operand, each code once, with a meaning", () => {
    const codes = postHelp.exits.map((exit) => exit.code);
    expect(codes).toContain(0);
    expect(codes).toContain(2);
    expect(new Set(codes).size).toBe(codes.length);
    for (const exit of postHelp.exits) {
      expect(exit.meaning.trim()).not.toBe("");
    }
  });

  it("says the route check and its resume run only with decision-two-way-check on, and that off the verdict posts as on main", () => {
    expect(postHelp.purpose).toContain(
      "With decision-two-way-check on, a verdict then has its brief's route checked",
    );
    expect(postHelp.purpose).toContain(
      "With decision-two-way-check off, which is the default, a verdict is posted and recorded as it is on main: no route is checked and nothing is resumed.",
    );
    expect(postHelp.effects.detail).toContain(
      "with decision-two-way-check on, it also appends one decision.route-checked event",
    );
  });

  it("shows a verdict's --json object with reused when decision-two-way-check is on, and main's object when it is off", () => {
    const verdictJson = postHelp.examples.find(
      (example) =>
        example.command.includes("verdict") &&
        example.command.includes("--json"),
    );
    expect(verdictJson?.shows).toContain('"reused":true');
    expect(verdictJson?.shows).toContain(
      'with decision-two-way-check off it is {"number":2600,"url":"<URL>"}',
    );
  });

  it("says it mutates GitHub and the ledger, and that the ledger is append-only", () => {
    expect(postHelp.effects.kind).toBe("mutates");
    expect(postHelp.effects.detail).toContain("shape:decision");
    expect(postHelp.effects.detail).toContain("append-only");
  });

  it("names related commands as decision commands", () => {
    for (const related of postHelp.seeAlso) {
      expect(related.startsWith("decision ")).toBe(true);
    }
  });
});

describe("the decision post help record: the researcher-only brief (#2471)", () => {
  it("says that with decision-research-first on, decision post brief refuses a brief from a session whose role is not researcher, and how to fix it", () => {
    expect(postHelp.purpose).toContain(
      "With decision-research-first on, decision post brief refuses a brief from a session whose role is not researcher: it names the session's role and says to post the brief from a researcher spawned with harness session spawn, and nothing is filed or recorded.",
    );
  });
});

describe("the decision post help record: when not to use, the researcher-only brief (#2471)", () => {
  it("says in whenNot that with decision-research-first on, a brief from a session whose role is not researcher is refused, with nothing filed or recorded", () => {
    expect(postHelp.whenNot).toContain(
      "With decision-research-first on, a brief from a session whose role is not researcher is refused: the refusal names that role and says to post the brief from a researcher spawned with harness session spawn, and nothing is filed or recorded.",
    );
  });
});

describe("the decision post help record: the --supersedes gate (#2777)", () => {
  it("says a brief given --supersedes is refused, naming the flag, with nothing filed or recorded, while decision-supersedes is off", () => {
    expect(postHelp.purpose).toContain(
      "A brief given --supersedes <n> names the earlier decision it replaces, and only with decision-supersedes on in the local overlay (off by default): with it off, the brief is refused, naming the flag, and nothing is filed or recorded.",
    );
  });

  it("says in the --supersedes flag that it is refused while decision-supersedes is off, and nothing is filed", () => {
    expect(postHelp.flags["supersedes"]).toContain(
      "While decision-supersedes is off in the local overlay (off by default), it is refused, naming the flag, and nothing is filed;",
    );
  });

  it("names the --supersedes refusal among exit 1's refusals, with the flag named", () => {
    const one = postHelp.exits.find((exit) => exit.code === 1);

    expect(one?.meaning).toContain(
      "--supersedes is given while decision-supersedes is off (the message names the flag)",
    );
  });
});

describe("the decision post help record: the reading operand (#2259)", () => {
  it("says the reading operand posts one sender-lined comment on the issue named by --issue, under a model marker, and records no ledger event", () => {
    expect(postHelp.purpose).toContain(
      "A reading (operand reading, with --issue <n>) read from stdin is posted as one sender-lined comment on the issue named by --issue, under a model marker that names the writing session and its recorded model",
    );
    expect(postHelp.effects.detail).toContain(
      "for reading, posts one comment on the decision's issue through gh and writes no ledger event",
    );
  });

  it("says a reading is refused, with nothing posted, when it is empty or carries a guardrail approval line", () => {
    expect(postHelp.whenNot).toContain(
      "A reading is refused, with nothing posted, when it is empty or carries a guardrail approval line",
    );
  });

  it("names --issue as the decision's issue for the reading operand, as well as the verdict's", () => {
    expect(postHelp.flags["issue"]).toContain("reading");
    expect(postHelp.flags["issue"]).toContain("verdict");
  });

  it("shows the reading operand's form, read from a file on stdin", () => {
    expect(postHelp.examples.map((example) => example.command)).toContain(
      "harness decision post reading --issue 2259 < reading.md",
    );
  });
});
