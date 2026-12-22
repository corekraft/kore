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

const HOURS = ["ok", "broke", "gone", "busy", "stuck", "reviewer", "renamed"];

const writers = (merged: string[] = []) =>
  lane.writersOf(
    [
      terminal(lane.LEAD, { id: "lead", parent: undefined }),
      terminal("ok", { state: "finished", exitCode: 0 }),
      terminal("broke", { state: "finished", exitCode: 1 }),
      terminal("gone", { state: "finished" }),
      terminal("busy"),
      terminal("stuck", { status: "blocked" }),
      terminal("renamed", { id: "new-terminal" }),
      terminal("shell"),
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
        "## Notes",
        "Now: outside",
      ),
    ).toEqual(PARSED);
  });

  it.each(["Blockers: a typo", "Blocker since yesterday: x"])(
    "refuses %j by its line number",
    (line) => {
      expect(cockpit("## Cockpit", line)).toBe(
        "Line 2 of /lanes/handoff.md is not a Cockpit line. Write `Goal:`, `Now:`, `Blocker:`, `Blocker since <UTC time>:`, `Ask <lane>:` or `Pull #<n> waits on <lane>`.",
      );
    },
  );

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

describe("the lane record", () => {
  it("is the record of the lane undercurrent, with text cut to 80 characters and at most 10 pulls", async () => {
    const record = lane.laneRecordOf({
      observedAt: AT.toISOString(),
      lastActivityAt: AT.toISOString(),
      cockpit: PARSED,
      pulls: Array.from({ length: 4 }, () => PULLS).flat(),
      writers: await writers(),
    });

    expect([record.name, record.goal, record.pulls.length]).toEqual([
      "undercurrent",
      "g".repeat(80),
      10,
    ]);
  });
});
