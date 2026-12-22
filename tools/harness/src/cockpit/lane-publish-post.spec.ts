import { describe, expect, it } from "vitest";
import { NOW, publish, RECORD } from "./lane-publish-support.js";

const UNCLEAN =
  "The lane record is not clean. Nothing is posted. Fix the source of each field, a line under `## Cockpit` or a pull title:\n";

describe("cockpit lane-publish redaction", () => {
  it.each([
    "read /srv/invented/notes",
    "read ~/invented",
    "read tools/invented/src",
    "read notes/invented.md",
    "mail someone@example.test",
    `${"a ".repeat(60)}/srv/invented`,
  ])("stops the post on %j and names only the field", async (text) => {
    const lane = publish({
      dryRun: false,
      handoff: `## Cockpit\nGoal: fine\nNow: ${text}`,
    });

    const outcome = await lane.run();

    expect(outcome).toEqual({
      ok: false,
      stderr: [`${UNCLEAN}$.now\n`],
    });
    expect(lane.dispatches()).toEqual([]);
  });

  it("stops the post on the fields the owner-name and token check refuses", async () => {
    const lane = publish({
      dryRun: false,
      redaction: "Refused:\n$.owner[2].text\n$.owner[3].text\n",
    });

    const outcome = await lane.run();

    expect(outcome).toEqual({
      ok: false,
      stderr: [`${UNCLEAN}$.blockers[0].text\n$.asks[0].text\n`],
    });
    expect(lane.dispatches()).toEqual([]);
    expect([...lane.files.keys()]).toEqual([
      "/lanes/undercurrent-lead.state",
      "/lanes/undercurrent-lead.handoff.md",
    ]);
  });

  it("stops the post when the owner-name and token check fails with no pointer", async () => {
    const lane = publish({ dryRun: false, redaction: "node: not found" });

    const outcome = await lane.run();

    expect(outcome).toEqual({
      ok: false,
      stderr: [
        "check-factory-redaction.mjs exited 1 and named no field, so nothing is posted. Run `node apps/undercurrent/schema/check-factory-redaction.mjs <record-file>` in this checkout to see why.\n",
      ],
    });
    expect(lane.dispatches()).toEqual([]);
  });

  it("stops the post with the pointers of the schema check", async () => {
    const lane = publish({ dryRun: false, schema: "Fix these:\n$.asks\n" });

    const outcome = await lane.run();

    expect(outcome).toEqual({ ok: false, stderr: ["Fix these:\n$.asks\n"] });
    expect(lane.dispatches()).toEqual([]);
  });
});

describe("cockpit lane-publish input", () => {
  it.each([
    [
      "## Notes\nGoal: elsewhere",
      "/lanes/undercurrent-lead.handoff.md has no `Goal:` line under `## Cockpit`. Add the section with one `Goal:` line and one `Now:` line, then run the command again.\n",
    ],
    [
      "## Cockpit\nGoal: fine\nBlockers: typo",
      "Line 3 of /lanes/undercurrent-lead.handoff.md is not a Cockpit line. Write `Goal:`, `Now:`, `Blocker:`, `Blocker since <UTC time>:`, `Ask <lane>:` or `Pull #<n> waits on <lane>`.\n",
    ],
    [
      "## Cockpit\nBlocker since yesterday: x",
      "Line 2 of /lanes/undercurrent-lead.handoff.md is not a Cockpit line. Write `Goal:`, `Now:`, `Blocker:`, `Blocker since <UTC time>:`, `Ask <lane>:` or `Pull #<n> waits on <lane>`.\n",
    ],
  ])("refuses the handoff %j", async (handoff, message) => {
    const outcome = await publish({ handoff }).run();

    expect(outcome).toEqual({ ok: false, stderr: [message] });
  });

  it("stops when the pull query fails", async () => {
    const outcome = await publish({ graphql: { code: 1, stdout: "" } }).run();

    expect(outcome).toEqual({
      ok: false,
      stderr: [
        "The GitHub pull query failed. Run `gh auth status`, then run the command again.\n",
      ],
    });
  });
});

describe("cockpit lane-publish post", () => {
  it("dispatches the record once to cockpit-lane-post.yml on main, 2 seconds after the query", async () => {
    const lane = publish({ dryRun: false });

    const outcome = await lane.run();

    expect(outcome.ok).toBe(true);
    expect(lane.dispatches()).toEqual([
      [
        "gh",
        "workflow",
        "run",
        "cockpit-lane-post.yml",
        "--repo",
        "corekraft/kore",
        "--ref",
        "main",
        "-f",
        `record=${JSON.stringify(RECORD)}`,
      ],
    ]);
    expect(lane.sleep).toHaveBeenCalledWith(2000);
    expect(lane.files.get("/main/.kore/cockpit/lane-posted-at")).toBe(NOW);
  });

  it("refuses a second post within 10 minutes", async () => {
    const lane = publish({ dryRun: false, stamp: "2026-03-04T09:51:00.000Z" });

    const outcome = await lane.run();

    expect(outcome).toEqual({
      ok: false,
      stderr: [
        "The last lane post was at 2026-03-04T09:51:00.000Z. A lane posts at most once in 10 minutes. Run the command again after 2026-03-04T10:01:00.000Z.\n",
      ],
    });
    expect(lane.dispatches()).toEqual([]);
  });
});
