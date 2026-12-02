import { describe, expect, it } from "vitest";
import { KINDS, parseEvent, POLLER_KINDS } from "./schema.js";

const stamp = { source: "claude", occurredAt: "2026-11-29T10:00:00.000Z" };
const github = { source: "github", occurredAt: "2026-11-29T11:00:00Z" };

describe("the decision brief event kinds", () => {
  it.each([
    "decision.brief-posted",
    "decision.verdict",
    "decision.route-checked",
    "decision.defaulted",
    "decision.overturned",
    "decision.superseded",
  ])("lists %s as a ledger kind", (kind) => {
    expect(KINDS).toContain(kind);
  });

  it("writes decision.overturned only from GitHub, as advisor.overturned is", () => {
    expect(POLLER_KINDS).toContain("decision.overturned");
    for (const kind of [
      "decision.brief-posted",
      "decision.verdict",
      "decision.route-checked",
      "decision.defaulted",
    ]) {
      expect(POLLER_KINDS, kind).not.toContain(kind);
    }
  });
});

describe("the decision.brief-posted event", () => {
  it("records a brief's issue, its category and the model and session that wrote it", () => {
    expect(
      parseEvent(
        {
          ...stamp,
          kind: "decision.brief-posted",
          number: 2241,
          label: "product-scope",
          role: "researcher",
          session: "decide-2241",
          writerModel: "claude-haiku-5-5",
        },
        "input",
      ).ok,
    ).toBe(true);
  });

  it("refuses a brief with no issue number, since its verdicts are counted by it", () => {
    expect(
      parseEvent(
        {
          ...stamp,
          kind: "decision.brief-posted",
          label: "architecture",
          writerModel: "claude-haiku-5-5",
        },
        "input",
      ),
    ).toMatchObject({ ok: false, field: "number" });
  });

  it("refuses a brief with no category", () => {
    expect(
      parseEvent(
        {
          ...stamp,
          kind: "decision.brief-posted",
          number: 2241,
          writerModel: "claude-haiku-5-5",
        },
        "input",
      ),
    ).toMatchObject({ ok: false, field: "label" });
  });

  it("refuses a brief with no model, since a verdict must come from a different one", () => {
    expect(
      parseEvent(
        {
          ...stamp,
          kind: "decision.brief-posted",
          number: 2241,
          label: "architecture",
          role: "researcher",
          session: "decide-2241",
        },
        "input",
      ),
    ).toMatchObject({ ok: false, field: "writerModel" });
  });
});

const verdict = {
  ...stamp,
  kind: "decision.verdict",
  number: 2241,
  role: "challenger",
  session: "challenge-2241",
  writerModel: "claude-sonnet-5-5",
};

describe("the decision.verdict event", () => {
  it("records a two-way or a one-way door, whether it escalates and whether the challenger was outside the product", () => {
    expect(
      parseEvent(
        {
          ...verdict,
          door: "two-way",
          escalates: false,
          outsideProduct: true,
        },
        "input",
      ).ok,
    ).toBe(true);
    expect(
      parseEvent(
        {
          ...verdict,
          door: "one-way",
          escalates: true,
          outsideProduct: false,
        },
        "input",
      ).ok,
    ).toBe(true);
  });

  it("refuses a door that is neither two-way nor one-way", () => {
    expect(
      parseEvent(
        {
          ...verdict,
          door: "advisor",
          escalates: false,
          outsideProduct: true,
        },
        "input",
      ),
    ).toMatchObject({ ok: false, field: "door" });
  });
});

describe("the decision.verdict event's content", () => {
  it("refuses a verdict that does not say whether it escalates", () => {
    expect(
      parseEvent(
        { ...verdict, door: "one-way", outsideProduct: true },
        "input",
      ),
    ).toMatchObject({ ok: false, field: "escalates" });
  });

  it("refuses the counter-argument's text, which stays on the issue", () => {
    expect(
      parseEvent(
        {
          ...verdict,
          door: "one-way",
          escalates: true,
          outsideProduct: false,
          counterArgument: "A flag still ships code.",
        },
        "input",
      ),
    ).toMatchObject({ ok: false, field: "counterArgument" });
  });

  it("refuses the door on a kind that is not a verdict", () => {
    expect(
      parseEvent(
        {
          ...stamp,
          kind: "decision.made",
          number: 2241,
          label: "naming",
          door: "one-way",
        },
        "input",
      ),
    ).toMatchObject({ ok: false, field: "door" });
  });
});

describe("the decision.route-checked event", () => {
  it("records the check's door beside the challenger's, with the challenger's session and the brief digest", () => {
    expect(
      parseEvent(
        {
          ...stamp,
          kind: "decision.route-checked",
          number: 2241,
          checkDoor: "two-way",
          challengerDoor: "one-way",
          session: "challenge-2241",
          digest: "a".repeat(64),
        },
        "input",
      ).ok,
    ).toBe(true);
  });

  it("refuses a route-check that names only one of the two doors", () => {
    expect(
      parseEvent(
        {
          ...stamp,
          kind: "decision.route-checked",
          number: 2241,
          checkDoor: "two-way",
        },
        "input",
      ),
    ).toMatchObject({ ok: false, field: "challengerDoor" });
  });
});

describe("the decision.defaulted event", () => {
  it("records whether the default closed the decision or only would have, as the audit flag says", () => {
    for (const wouldDefault of [true, false]) {
      expect(
        parseEvent(
          {
            ...stamp,
            kind: "decision.defaulted",
            number: 2241,
            label: "architecture",
            wouldDefault,
          },
          "input",
        ).ok,
      ).toBe(true);
    }
  });

  it("refuses a default with no audit flag, since the figure cannot tell an audit from a close", () => {
    expect(
      parseEvent(
        {
          ...stamp,
          kind: "decision.defaulted",
          number: 2241,
          label: "architecture",
        },
        "input",
      ),
    ).toMatchObject({ ok: false, field: "wouldDefault" });
  });

  it("refuses a default with no issue number", () => {
    expect(
      parseEvent(
        {
          ...stamp,
          kind: "decision.defaulted",
          label: "architecture",
          wouldDefault: false,
        },
        "input",
      ),
    ).toMatchObject({ ok: false, field: "number" });
  });
});

describe("the decision.overturned event", () => {
  it("records a reopen or edit of a defaulted decision by its issue number, read from GitHub", () => {
    expect(
      parseEvent(
        { ...github, kind: "decision.overturned", number: 2241 },
        "input",
      ).ok,
    ).toBe(true);
  });

  it("refuses an overturn with no issue number, since a revert is counted by it", () => {
    expect(
      parseEvent({ ...github, kind: "decision.overturned" }, "input"),
    ).toMatchObject({ ok: false, field: "number" });
  });
});

describe("the decision.superseded event", () => {
  it("records the new brief's issue and the earlier decision's issue it supersedes", () => {
    expect(
      parseEvent(
        {
          ...stamp,
          kind: "decision.superseded",
          number: 2777,
          supersedes: 2189,
        },
        "input",
      ).ok,
    ).toBe(true);
  });

  it("is written by the brief post command, never by GitHub's poller", () => {
    expect(POLLER_KINDS).not.toContain("decision.superseded");
  });

  it("refuses a supersession with no earlier issue, since the default it reverts is found by it", () => {
    expect(
      parseEvent(
        { ...stamp, kind: "decision.superseded", number: 2777 },
        "input",
      ),
    ).toMatchObject({ ok: false, field: "supersedes" });
  });

  it.each([0, 1.5, "2189"])(
    "refuses a supersedes of %s, which is not a positive issue number",
    (supersedes) => {
      expect(
        parseEvent(
          { ...stamp, kind: "decision.superseded", number: 2777, supersedes },
          "input",
        ),
      ).toMatchObject({ ok: false, field: "supersedes" });
    },
  );
});
