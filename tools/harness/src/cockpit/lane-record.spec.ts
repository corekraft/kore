import { describe, expect, it } from "vitest";
import * as lane from "./lane-record.js";

const AT = new Date("2026-03-04T10:00:00.000Z");
const cockpit = (...lines: string[]) =>
  lane.cockpitOf(lines.join("\n"), "/lanes/handoff.md", AT);

const PARSED = {
  goal: "g".repeat(90),
  now: "an invented step",
  blockers: [
    { text: "a shut gate", sinceHours: 2 },
    { text: "another gate", sinceHours: null },
  ],
  asks: [{ text: "read the plan", to: "lane-b" }],
  waits: new Map([
    [12, "lane-b"],
    [13, null],
  ]),
  writers: new Set(["far"]),
};

const node = (number: number, headRefName: string, state?: string) => ({
  number,
  title: `change ${number}`,
  url: `https://github.com/corekraft/kore/pull/${number}`,
  headRefName,
  isCrossRepository: number === 14,
  commits: {
    nodes:
      state === undefined ? [] : [{ commit: { statusCheckRollup: { state } } }],
  },
});

const PULLS = lane.pullsOf(
  [
    node(11, "one", "FAILURE"),
    node(12, "other", "PENDING"),
    node(13, "other"),
    node(14, "one"),
    node(15, "other"),
  ],
  new Set(["one"]),
  PARSED.waits,
);

const terminal = (name: string, more = {}) => ({
  id: `id-${name}`,
  name,
  parent: "lead",
  state: "live" as const,
  labels: {},
  cwd: "/",
  ...more,
});

const HOURS = "ok broke gone busy stuck reviewer renamed far".split(" ");

const writers = (merged: string[] = [], named: string[] = []) =>
  lane.writersOf(
    [
      terminal(lane.LEAD, { id: "lead", parent: undefined }),
      terminal("ok", { state: "finished", exitCode: 0 }),
      terminal("broke", { state: "finished", exitCode: 1 }),
      terminal("gone", { state: "finished" }),
      terminal("busy"),
      terminal("stuck", { status: "blocked" }),
      terminal("renamed", { id: "new-terminal" }),
      terminal("shell", { createdMs: Date.parse("2026-03-04T06:30Z") }),
      terminal("over", { parent: "elsewhere", state: "finished" }),
      terminal("reviewer"),
      terminal("far", { parent: "elsewhere" }),
    ],
    async (name) =>
      name === "shell"
        ? undefined
        : {
            role: name === "reviewer" ? "reviewer" : "writer",
            terminal: `id-${name}`,
            createdAt: `2026-03-04T0${HOURS.indexOf(name)}:00:00Z`,
          },
    new Set(merged),
    new Set(named),
  );

describe("the Cockpit section of a handoff file", () => {
  it("gives the goal, the step, the blockers, the asks and the pulls, and nothing outside the section", () => {
    expect(
      cockpit(
        "Goal: outside",
        "## Cockpit",
        `Goal: ${PARSED.goal}`,
        "- Now: an invented step",
        "Blocker since 2026-03-04T07:30:00Z: a shut gate",
        "Blocker: another gate",
        "Ask lane-b: read the plan",
        "Pull #12 waits on lane-b",
        "Pull #13",
        "Writer far",
        "## Notes",
        "Now: outside",
      ),
    ).toEqual(PARSED);
  });

  it.each(["Blockers: a typo", "Blocker since yesterday: x"])(
    "refuses %j by its line number",
    (line) => {
      expect(cockpit("## Cockpit", line)).toBe(
        "Line 2 of /lanes/handoff.md is not a Cockpit line. Write `Goal:`, `Now:`, `Blocker:`, `Blocker since <UTC time>:`, `Ask <lane>:`, `Writer <terminal name>` or `Pull #<n> waits on <lane>`.",
      );
    },
  );

  const tooMany =
    "is one blocker or ask too many. A lane record holds at most 5 of each. Remove the line.";
  const noLane =
    "names no lane. Write a lane name of a to z, 0 to 9 and `-`, at most 40 characters, with no run of 20 or more hex characters, such as `owner-main`.";

  it.each([
    [Array<string>(6).fill("Blocker: x"), 7, tooMany],
    [Array<string>(6).fill("Ask lane-b: x"), 7, tooMany],
    [["Ask Lane_B: x"], 2, noLane],
    [["Pull #1 waits on Lane_B"], 2, noLane],
    [[`Ask lane-${"0f".repeat(10)}: x`], 2, noLane],
  ])("refuses %j, which the record cannot hold", (lines, at, problem) => {
    expect(cockpit("## Cockpit", ...lines)).toBe(
      `Line ${at} of /lanes/handoff.md ${problem}`,
    );
  });

  it.each([
    ["Goal", "Now: x"],
    ["Now", "Goal: x"],
  ])("refuses a section with no %s line", (label, only) => {
    expect(cockpit("## Cockpit", only)).toBe(
      `/lanes/handoff.md has no \`${label}:\` line under \`## Cockpit\`. Add the section with one \`Goal:\` line and one \`Now:\` line, then run the command again.`,
    );
  });
});

describe("the writers of the lane", () => {
  it("are the writer sessions under the lead, working first and then newest, with the merged and failed outcomes", async () => {
    const found = await writers(["ok"]);

    expect(
      found.map((w) => `${w.name} ${w.state} ${w.outcome}`).join(", "),
    ).toBe(
      "busy working none, stuck stopped none, gone stopped none, broke failed failed, ok done merged",
    );
  });
});

describe("a Writer line", () => {
  it("gives a row for each live terminal it names, under any parent, and none for another name", async () => {
    const named = ["far", "shell", "over", "ghost"];
    const found = await writers([], named);

    expect(
      found
        .filter((each) => named.includes(each.name))
        .map((each) => `${each.name} ${each.startedAt}`),
    ).toEqual(["far 2026-03-04T07:00:00Z", "shell 2026-03-04T06:30:00.000Z"]);
  });
});

describe("the pulls of the lane", () => {
  it("are the pulls a line names, first, then the pulls of a writer branch, never a fork", () => {
    expect(
      PULLS.map((each) => [each.title, each.checks, each.waitingOn]),
    ).toEqual([
      ["change 12", "running", "lane-b"],
      ["change 13", "none", null],
      ["change 11", "failing", null],
    ]);
  });
});

async function recordWith(text: string) {
  const found = await writers();
  return lane.laneRecordOf({
    observedAt: AT.toISOString(),
    lastActivityAt: AT.toISOString(),
    cockpit: {
      goal: text,
      now: text,
      blockers: [{ text, sinceHours: null }],
      asks: [{ text, to: "lane-b" }],
      waits: new Map(),
      writers: new Set(),
    },
    pulls: [...PULLS, ...PULLS, ...PULLS, ...PULLS].map((pull) => ({
      ...pull,
      title: text,
    })),
    writers: [...found, ...found, ...found],
  });
}

const textsOf = (record: Awaited<ReturnType<typeof recordWith>>) => [
  record.goal,
  record.now,
  record.blockers[0]?.text,
  record.asks[0]?.text,
  record.pulls[9]?.title,
];

const LINK = "https://github.com/corekraft/kore/pull/11";

describe("the lane record", () => {
  it("is the record of the lane undercurrent, with each long text cut to whole words and each list capped", async () => {
    const record = await recordWith("word ".repeat(20));
    const sent = "word ".repeat(16).trim();

    expect(textsOf(record)).toEqual(Array<string>(5).fill(sent));
    expect([record.name, record.pulls.length, record.writers.length]).toEqual([
      "undercurrent",
      10,
      10,
    ]);
  });
});

describe("the lane that the record is posted for", () => {
  it("is undercurrent, whatever lanes its handoff file and pulls name", () => {
    const record = lane.laneRecordOf({
      observedAt: AT.toISOString(),
      lastActivityAt: AT.toISOString(),
      cockpit: {
        ...PARSED,
        goal: "the goal of lane-b",
        writers: new Set(["lane-b"]),
      },
      pulls: PULLS,
      writers: [],
    });

    expect(record.name).toBe("undercurrent");
  });
});

const FIFTEEN = "word ".repeat(15);

describe("the text that is sent in place of a long one", () => {
  it.each([
    ["x".repeat(80), "x".repeat(80)],
    [`${FIFTEEN}abcdefghij`, FIFTEEN.trim()],
    [`${FIFTEEN}words more`, `${FIFTEEN}words`],
    [`${FIFTEEN}word and more`, `${FIFTEEN}word`],
    [`${"word ".repeat(9)}${LINK}`, "word ".repeat(9).trim()],
    ["x".repeat(81), "text not shown"],
  ])("sends %j as %j, which ends at a whole word", (text, sent) => {
    expect(lane.sentTextOf(text)).toBe(sent);
  });
});
