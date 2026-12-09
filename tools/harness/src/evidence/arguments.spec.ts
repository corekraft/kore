import { describe, expect, it } from "vitest";
import { JudgeError } from "../judge/index.js";
import { evidenceArguments } from "./arguments.js";

const refusal = (text: string): string => {
  try {
    evidenceArguments(text);
  } catch (error) {
    if (error instanceof JudgeError) {
      return error.message;
    }
    throw error;
  }
  throw new Error("expected a refusal, got an accepted argument list");
};

describe("evidenceArguments: what the evidence workflow accepts", () => {
  it("collects each --run and --test in the order given, and the diagram text", () => {
    expect(
      evidenceArguments(
        JSON.stringify([
          "--run",
          "mise run test-related a.spec.ts",
          "--test",
          "mise run test-related b.spec.ts",
          "--run",
          "mise run lint",
          "--diagram",
          "graph TD; A-->B",
        ]),
      ),
    ).toEqual({
      commands: ["mise run test-related a.spec.ts", "mise run lint"],
      tests: ["mise run test-related b.spec.ts"],
      diagram: "graph TD; A-->B",
    });
  });

  it("accepts a list with no diagram and leaves the diagram out", () => {
    expect(evidenceArguments(JSON.stringify(["--run", "npm test"]))).toEqual({
      commands: ["npm test"],
      tests: [],
    });
  });

  it("keeps a value that looks like a flag as the value of its option", () => {
    expect(
      evidenceArguments(JSON.stringify(["--run", "--json", "--test", "--x"])),
    ).toEqual({ commands: ["--json"], tests: ["--x"] });
  });
});

describe("evidenceArguments: what the evidence workflow refuses", () => {
  it.each([
    ["--json", "--json"],
    ["--repo", "--repo"],
    ["--help", "--help"],
    ["a bare word", "npm test"],
    ["a short flag", "-r"],
    ["an option joined to its value", "--run=npm test"],
  ])("refuses %s, naming it and the three options it accepts", (_what, arg) => {
    expect(refusal(JSON.stringify([arg, "x"]))).toBe(
      `The evidence workflow accepts only --run, --test and --diagram, each followed by its value, and refuses ${JSON.stringify(arg)}. Remove it and rerun harness pr evidence.`,
    );
  });

  it("refuses an option with no value after it", () => {
    expect(refusal(JSON.stringify(["--run", "npm test", "--test"]))).toBe(
      "The evidence workflow needs a value after --test and found the end of the list. Add the value and rerun harness pr evidence.",
    );
  });

  it("refuses an empty value", () => {
    expect(refusal(JSON.stringify(["--run", ""]))).toBe(
      "The evidence workflow needs a value after --run and found an empty one. Add the value and rerun harness pr evidence.",
    );
  });

  it("refuses a second --diagram, since a body holds one diagram", () => {
    expect(
      refusal(
        JSON.stringify(["--run", "x", "--diagram", "a", "--diagram", "b"]),
      ),
    ).toBe(
      "The evidence workflow accepts one --diagram, and found a second. Remove it and rerun harness pr evidence.",
    );
  });

  it("refuses a list with no --run, since no command would run", () => {
    expect(refusal(JSON.stringify(["--test", "npm test"]))).toBe(
      "The evidence workflow needs at least one --run. Add one and rerun harness pr evidence.",
    );
  });

  it.each([
    ["text that is not JSON", "--run npm"],
    ["a JSON object", '{"run":"x"}'],
    ["a list with a number in it", '["--run", 1]'],
    ["a list with a nested list", '["--run", ["x"]]'],
  ])("refuses %s, and says how to write the list", (_what, text) => {
    expect(refusal(text)).toBe(
      'The evidence workflow arguments must be one JSON list of strings, such as ["--run","npm test"]. Fix the list and rerun harness pr evidence.',
    );
  });
});
