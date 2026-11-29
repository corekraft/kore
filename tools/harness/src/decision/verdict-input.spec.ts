import { describe, expect, it } from "vitest";
import { parseVerdictInput } from "./verdict-input.js";

// parseVerdictInput is pure: it reads a challenger's verdict from stdin and returns its fields, or the
// reason it refuses. Each case is a whole stdin body, so the tests read as what a challenger writes.

const TESTS_TICKED = `### Two-way-door tests

- [x] Behind an off flag, or changes no behaviour
- [x] \`git revert\` undoes it completely
- [x] Has no external effect
- [x] Destroys nothing and supersedes no accepted ADR
`;

const COUNTER = `### Strongest counter-argument

A flag that is off still ships the dead path.
`;

function twoWay(overrides: Partial<Record<string, string>> = {}): string {
  const sections = {
    route: "two-way",
    tests: TESTS_TICKED,
    counter: COUNTER,
    escalates: "no",
    ...overrides,
  };
  return [
    "### Route\n\n" + sections.route,
    sections.tests,
    sections.counter,
    "### Escalates\n\n" + sections.escalates,
  ].join("\n");
}

describe("parseVerdictInput: a complete verdict", () => {
  it("reads a two-way route, its four passing tests, the counter-argument and escalation", () => {
    expect(parseVerdictInput(twoWay())).toStrictEqual({
      input: {
        door: "two-way",
        tests: {
          flagOrNoChange: true,
          revertable: true,
          noExternalEffect: true,
          destroysNothing: true,
        },
        counterArgument: "A flag that is off still ships the dead path.",
        escalates: false,
      },
    });
  });

  it("reads a one-way route with no tests section, and an escalation of yes", () => {
    const body = ["### Route\n\none-way", COUNTER, "### Escalates\n\nyes"].join(
      "\n",
    );

    expect(parseVerdictInput(body)).toStrictEqual({
      input: {
        door: "one-way",
        counterArgument: "A flag that is off still ships the dead path.",
        escalates: true,
      },
    });
  });

  it("reads a CRLF body the way it reads an LF one", () => {
    const body = twoWay().replace(/\n/g, "\r\n");

    expect(parseVerdictInput(body)).toStrictEqual(parseVerdictInput(twoWay()));
  });

  it("names the route in any case and with spaces around it", () => {
    expect(parseVerdictInput(twoWay({ route: "  Two-Way  " }))).toHaveProperty(
      "input.door",
      "two-way",
    );
  });
});

describe("parseVerdictInput: refusals name what is wrong", () => {
  it("refuses a body with no Route section, naming the section", () => {
    const body = [TESTS_TICKED, COUNTER, "### Escalates\n\nno"].join("\n");

    expect(parseVerdictInput(body)).toStrictEqual({
      error: expect.stringMatching(/"### Route" section is missing/) as string,
    });
  });

  it("refuses a route that is neither two-way nor one-way", () => {
    expect(parseVerdictInput(twoWay({ route: "maybe" }))).toHaveProperty(
      "error",
      expect.stringMatching(/"maybe", not two-way or one-way/),
    );
  });

  it("refuses a two-way route with an unticked test, saying one-way is the route for it", () => {
    const unticked = TESTS_TICKED.replace(
      "- [x] Has no external effect",
      "- [ ] Has no external effect",
    );

    expect(parseVerdictInput(twoWay({ tests: unticked }))).toHaveProperty(
      "error",
      expect.stringMatching(
        /needs all four tests ticked[\s\S]*give route one-way/,
      ),
    );
  });

  it("refuses a two-way route with no tests section at all", () => {
    const body = ["### Route\n\ntwo-way", COUNTER, "### Escalates\n\nno"].join(
      "\n",
    );

    expect(parseVerdictInput(body)).toHaveProperty(
      "error",
      expect.stringMatching(/"### Two-way-door tests" section is missing/),
    );
  });

  it("refuses a tests section that does not list the four checkboxes", () => {
    const three = TESTS_TICKED.replace(/- \[x\] Destroys[^\n]*\n/, "");

    expect(parseVerdictInput(twoWay({ tests: three }))).toHaveProperty(
      "error",
      expect.stringMatching(/lists 3 tests, not the four/),
    );
  });

  it("refuses a one-way route that carries tests, since a one-way verdict carries none", () => {
    const body = [
      "### Route\n\none-way",
      TESTS_TICKED,
      COUNTER,
      "### Escalates\n\nno",
    ].join("\n");

    expect(parseVerdictInput(body)).toHaveProperty(
      "error",
      expect.stringMatching(/one-way route carries no tests/),
    );
  });
});

describe("parseVerdictInput: refusals of the counter-argument and escalation", () => {
  it("refuses an empty or unanswered counter-argument", () => {
    expect(
      parseVerdictInput(
        twoWay({
          counter: "### Strongest counter-argument\n\n_No response_\n",
        }),
      ),
    ).toHaveProperty(
      "error",
      expect.stringMatching(/counter-argument.*_No response_/),
    );
    expect(
      parseVerdictInput(
        twoWay({ counter: "### Strongest counter-argument\n\n" }),
      ),
    ).toHaveProperty(
      "error",
      expect.stringMatching(/counter-argument is empty/),
    );
  });

  it("refuses an escalation that is neither yes nor no", () => {
    expect(parseVerdictInput(twoWay({ escalates: "perhaps" }))).toHaveProperty(
      "error",
      expect.stringMatching(/Escalates.*yes or no/),
    );
  });

  it("refuses a heading that appears twice, so no answer is read by chance", () => {
    expect(
      parseVerdictInput(`${twoWay()}\n### Route\n\ntwo-way\n`),
    ).toHaveProperty(
      "error",
      expect.stringMatching(/"### Route" section appears more than once/),
    );
  });
});
