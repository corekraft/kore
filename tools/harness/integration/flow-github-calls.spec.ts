import { describe, expect, it } from "vitest";
import { domains } from "../src/cli/index.js";
import type { Command, CommandContext } from "../src/runtime/index.js";
import { at, testHarness } from "../src/testing/index.js";

const LEDGER = "/repo/ledger.jsonl";

const EVENTS = [
  at(100, "pr.linked", { number: 7, agent: "writer-7", session: "writer-7" }),
  at(200, "github.call", {
    label: "pr checks",
    role: "writer",
    agent: "writer-7",
    session: "s1",
  }),
  at(300, "github.call", {
    label: "pr checks",
    role: "writer",
    agent: "writer-7",
    session: "s1",
  }),
  at(400, "github.call", {
    label: "api repos/:number",
    role: "reviewer",
    session: "s2",
  }),
  at(500, "pr.merged", { source: "github", number: 7 }),
  at(4000, "github.call", {
    label: "pr checks",
    role: "writer",
    agent: "writer-7",
    session: "s1",
  }),
];

const LINES = EVENTS.map((event) => `${JSON.stringify(event)}\n`).join("");

function githubCalls(): Command {
  const command = domains.flow["github-calls"];
  if (command === undefined) {
    throw new Error("No flow github-calls command is registered.");
  }
  return command;
}

const OPTIONS = {
  ledger: LEDGER,
  since: "2026-01-02T00:00:00Z",
  until: "2026-01-02T01:00:00Z",
};

function contextOf(json: boolean) {
  const h = testHarness({ files: { [LEDGER]: LINES } });
  const context: CommandContext = { json, options: OPTIONS, deps: h.deps };
  return { context, deps: h.deps, out: () => h.out() };
}

describe("flow github-calls over a real ledger file", () => {
  it("prints the window's requests, its callers and each merged pull request's requests as text", async () => {
    const { context, out } = contextOf(false);

    expect(await githubCalls().run(context)).toBe(0);
    expect(out()).toContain(
      "GitHub calls from 2026-01-02T00:00:00.000Z to 2026-01-02T01:00:00.000Z: 3 requests",
    );
    expect(out()).toContain("  writer pr checks: 2");
    expect(out()).toContain("  #7: 2 requests");
    expect(out()).toContain(
      "Not attributed to a merged pull request: 1 requests",
    );
  });

  it("prints the same figures as one JSON object, and leaves out the call after the window", async () => {
    const { context, out } = contextOf(true);

    await githubCalls().run(context);

    expect(JSON.parse(out())).toEqual({
      since: "2026-01-02T00:00:00.000Z",
      until: "2026-01-02T01:00:00.000Z",
      requests: 3,
      callers: [
        { role: "writer", command: "pr checks", requests: 2 },
        { role: "reviewer", command: "api repos/:number", requests: 1 },
      ],
      pulls: [{ number: 7, requests: 2 }],
      unattributed: 1,
      skippedLines: 0,
    });
  });

  it("writes nothing to the ledger file", async () => {
    const { context, deps } = contextOf(false);

    await githubCalls().run(context);

    expect(await deps.fs.readFile(LEDGER)).toBe(LINES);
  });
});
