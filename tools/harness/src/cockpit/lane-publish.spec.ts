import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  HANDOFF,
  NOW,
  PULL,
  STATE,
  reading,
  refusal,
  section,
} from "./lane-publish-support.js";

describe("the lane record from the host", () => {
  it("holds the live handoff file, the state file time, the pulls and the writers, and the schema accepts it", async () => {
    const { checkSnapshot } = await vi.importActual<{
      checkSnapshot: (schema: unknown, text: string) => unknown[];
    }>("../../../../apps/undercurrent/schema/check.mjs");
    const schema = readFileSync(
      resolve(
        import.meta.dirname,
        "../../../../apps/undercurrent/schema/lane-record.schema.json",
      ),
      "utf8",
    );

    const outcome = await reading().run();

    const record = outcome.ok ? outcome.record : undefined;
    expect(record).toMatchObject({
      goal: "An invented goal",
      now: "An invented step",
      lastActivityAt: "2026-03-04T09:59:00.000Z",
      pulls: [{ title: PULL.title, checks: "none" }],
      writers: [{ name: "writer-one", state: "working" }],
    });
    expect(checkSnapshot(JSON.parse(schema), JSON.stringify(record))).toEqual(
      [],
    );
  });

  it.each([STATE, HANDOFF])("refuses when %s is missing", async (path) => {
    const outcome = await reading({ files: { [path]: undefined } }).run();

    expect(outcome).toEqual(
      refusal(
        `There is no file ${path}. Pass --lanes-dir with the folder that holds undercurrent-lead.state and handoff/undercurrent-lead.md.`,
      ),
    );
  });

  it("refuses a section it cannot read, and names the file", async () => {
    const outcome = await reading({ handoff: section("Nwo: typo") }).run();

    expect(outcome.ok ? "" : outcome.stderr[0]).toMatch(
      `Line 3 of ${HANDOFF} is not a Cockpit line.`,
    );
  });

  it.each([
    [
      { graphqlCode: 1 },
      "The GitHub pull query failed: API rate limit exceeded. Run the command again after you fix that cause. If gh says that it is not signed in, run `gh auth status`.",
    ],
    [
      { terminalError: { message: "hc is not installed" } },
      "hc could not list the terminals: hc is not installed. Run `hc ls`, then run the command again.",
    ],
  ])("stops when a source fails: %j", async (fake, line) => {
    expect(await reading(fake).run()).toEqual(refusal(line));
  });
});

describe("a terminal that a Writer line names", () => {
  it("counts a writer a line names, with the start time of its terminal when no session record is its own", async () => {
    const handoff = section("Now: An invented step", "Writer far");

    const outcome = await reading({ handoff }).run();

    expect(outcome.ok ? outcome.record.writers : []).toMatchObject([
      { name: "writer-one", startedAt: NOW },
      { name: "far", startedAt: NOW },
    ]);
  });

  it("stops when hc cannot read a terminal that a line names, and does not print the name", async () => {
    const handoff = section("Now: An invented step", "Writer far");

    const outcome = await reading({ handoff, getError: "unavailable" }).run();

    expect(outcome).toEqual(
      refusal(
        "hc could not read a terminal that a `Writer` line names: no answer. Run `hc ls`, then run the command again.",
      ),
    );
  });

  it("builds the record without a named terminal that is gone at the time of its read", async () => {
    const handoff = section("Now: An invented step", "Writer far");

    const outcome = await reading({ handoff, getError: "not-found" }).run();

    expect(outcome.ok ? outcome.record.writers : []).toMatchObject([
      { name: "writer-one" },
    ]);
    expect(outcome.ok && outcome.record.writers).toHaveLength(1);
  });
});

describe("a command of the lane record that does not answer", () => {
  it("has 60 seconds for the pull query", async () => {
    const reader = reading();

    await reader.run();

    expect(reader.limits[0]).toBe(60_000);
  });

  it.each([
    [
      "api" as const,
      "gh did not answer in 60 seconds, so the pull requests of the lane are not read. Run `gh auth status`, then run the command again.",
    ],
  ])("is named with its fix: %s", async (silent, line) => {
    expect(await reading({ silent }).run()).toEqual(refusal(line));
  });
});
