import { describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { stageClockGhOf } from "./stage-clock-gh.js";
import {
  openStageClockTicket,
  type StageClockTicketRequest,
} from "./stage-clock-ticket-open.js";

const REPO = "corekraft/kore";
const FLAG = "new-cart";
const STAGE = "percentage";
const SEVEN_DAYS_SECONDS = 7 * 24 * 60 * 60;
const MARKER = "stage-clock-ticket: new-cart percentage";
const URL_9001 = "https://github.com/corekraft/kore/issues/9001";
const LIST_ARGS = [
  "issue",
  "list",
  "--repo",
  "corekraft/kore",
  "--state",
  "open",
  "--label",
  "product-app-flags",
  "--search",
  "stage-clock-ticket: new-cart percentage in:body",
  "--json",
  "number,url,body",
  "--limit",
  "100",
];
const REQUEST: StageClockTicketRequest = {
  title: "Stage clock: flag new-cart has been in stage percentage for 7 days",
  body: `For the flag owner role.\n\n${MARKER}\n`,
  labels: ["ready-for-agent", "shape:dev-tooling", "product-app-flags"],
};
const CREATE_ARGS = [
  "issue",
  "create",
  "--repo",
  "corekraft/kore",
  "--title",
  REQUEST.title,
  "--body-file",
  "-",
  "--label",
  "ready-for-agent",
  "--label",
  "shape:dev-tooling",
  "--label",
  "product-app-flags",
];

function runnerAnswering(
  result: { stdout?: string; stderr?: string; code?: number } = {},
) {
  const run = vi.fn<Runner["run"]>();
  run.mockResolvedValue({
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
    code: result.code ?? 0,
  });
  return { run, runner: { run } };
}

function ticketStore(initial: { number: number; body: string }[] = []) {
  const tickets = initial.map(({ number, body }) => ({
    number,
    url: `https://github.com/corekraft/kore/issues/${number}`,
    body,
  }));
  const run = vi.fn<Runner["run"]>(async (_command, args, options) => {
    if (args[1] === "list") {
      return { stdout: JSON.stringify(tickets), stderr: "", code: 0 };
    }
    const number = tickets.length + 1;
    const url = `https://github.com/corekraft/kore/issues/${number}`;
    tickets.push({ number, url, body: options?.input ?? "" });
    return { stdout: `${url}\n`, stderr: "", code: 0 };
  });
  return { run, runner: { run }, tickets };
}

describe("stageClockGhOf lists the open stage clock tickets", () => {
  it("lists the open tickets of a flag and stage with one gh issue list call", async () => {
    const { run, runner } = runnerAnswering({ stdout: "[]" });

    await stageClockGhOf(runner, REPO).listOpenTickets(FLAG, STAGE);

    expect(run.mock.calls).toEqual([["gh", LIST_ARGS]]);
  });

  it("returns the number and url of each ticket whose body has the marker line, in the order gh gives them", async () => {
    const { runner } = runnerAnswering({
      stdout: JSON.stringify([
        {
          number: 11,
          url: "https://github.com/corekraft/kore/issues/11",
          body: `For the flag owner role.\n\n${MARKER}\n`,
        },
        {
          number: 12,
          url: "https://github.com/corekraft/kore/issues/12",
          body: MARKER,
        },
      ]),
    });

    expect(
      await stageClockGhOf(runner, REPO).listOpenTickets(FLAG, STAGE),
    ).toEqual([
      { number: 11, url: "https://github.com/corekraft/kore/issues/11" },
      { number: 12, url: "https://github.com/corekraft/kore/issues/12" },
    ]);
  });

  it("leaves out a ticket that the search returns but whose marker line names another stage or flag", async () => {
    const { runner } = runnerAnswering({
      stdout: JSON.stringify([
        {
          number: 13,
          url: "https://github.com/corekraft/kore/issues/13",
          body: "stage-clock-ticket: new-cart named-user",
        },
        {
          number: 14,
          url: "https://github.com/corekraft/kore/issues/14",
          body: "stage-clock-ticket: old-cart percentage",
        },
        {
          number: 15,
          url: "https://github.com/corekraft/kore/issues/15",
          body: `${MARKER}\n`,
        },
        {
          number: 16,
          url: "https://github.com/corekraft/kore/issues/16",
          body: `The text says ${MARKER} inside a sentence.`,
        },
      ]),
    });

    expect(
      await stageClockGhOf(runner, REPO).listOpenTickets(FLAG, STAGE),
    ).toEqual([
      { number: 15, url: "https://github.com/corekraft/kore/issues/15" },
    ]);
  });

  it("returns an empty list when gh finds no ticket", async () => {
    const { runner } = runnerAnswering({ stdout: "[]" });

    expect(
      await stageClockGhOf(runner, REPO).listOpenTickets(FLAG, STAGE),
    ).toEqual([]);
  });
});

describe("stageClockGhOf creates a stage clock ticket", () => {
  it("creates one ticket with one gh issue create call, the body on stdin and a label pair for each label", async () => {
    const { run, runner } = runnerAnswering({ stdout: `${URL_9001}\n` });

    await stageClockGhOf(runner, REPO).createTicket(REQUEST);

    expect(run.mock.calls).toEqual([
      ["gh", CREATE_ARGS, { input: REQUEST.body }],
    ]);
  });

  it("returns the number and the url that gh prints on stdout", async () => {
    const { runner } = runnerAnswering({ stdout: `${URL_9001}\n` });

    expect(await stageClockGhOf(runner, REPO).createTicket(REQUEST)).toEqual({
      number: 9001,
      url: URL_9001,
    });
  });
});

describe("stageClockGhOf refuses an answer it cannot use", () => {
  it("throws an error that names the flag, the stage and the stderr when gh issue list exits non-zero", async () => {
    const { runner } = runnerAnswering({
      stderr: "HTTP 403: Resource not accessible\n",
      code: 1,
    });

    await expect(
      stageClockGhOf(runner, REPO).listOpenTickets(FLAG, STAGE),
    ).rejects.toThrow(
      new Error(
        "gh issue list failed for flag new-cart stage percentage: HTTP 403: Resource not accessible. Check gh auth status, then run the command again.",
      ),
    );
  });

  it("throws an error that quotes the stderr when gh issue create exits non-zero", async () => {
    const { runner } = runnerAnswering({
      stderr: "could not create issue\n",
      code: 1,
    });

    await expect(
      stageClockGhOf(runner, REPO).createTicket(REQUEST),
    ).rejects.toThrow(
      new Error(
        "gh issue create failed: could not create issue. Check gh auth status, then run the command again.",
      ),
    );
  });

  it.each([
    ["stdout that is not JSON", "not json"],
    ["JSON that is not an array", JSON.stringify({ items: [] })],
    ["a row with no body", JSON.stringify([{ number: 1, url: URL_9001 }])],
    [
      "a row with no whole number",
      JSON.stringify([{ number: 1.5, url: URL_9001, body: MARKER }]),
    ],
  ])("throws the unreadable error for %s", async (_label, stdout) => {
    const { runner } = runnerAnswering({ stdout });

    await expect(
      stageClockGhOf(runner, REPO).listOpenTickets(FLAG, STAGE),
    ).rejects.toThrow(
      new Error(
        "gh returned unreadable tickets for flag new-cart stage percentage. Run the command again.",
      ),
    );
  });

  it("throws an error that quotes the stdout when the url printed by gh issue create ends in no number", async () => {
    const { runner } = runnerAnswering({
      stdout: "https://github.com/corekraft/kore/issues/new\n",
    });

    await expect(
      stageClockGhOf(runner, REPO).createTicket(REQUEST),
    ).rejects.toThrow(
      new Error(
        'gh issue create printed "https://github.com/corekraft/kore/issues/new", which ends in no ticket number. Check the open tickets before you run the command again, because a ticket may exist.',
      ),
    );
  });
});

describe("stageClockGhOf works with openStageClockTicket", () => {
  it("opens one ticket on the first call and none on the second", async () => {
    const store = ticketStore();
    const gh = stageClockGhOf(store.runner, REPO);

    const first = await openStageClockTicket(
      FLAG,
      STAGE,
      SEVEN_DAYS_SECONDS,
      gh,
    );
    const second = await openStageClockTicket(
      FLAG,
      STAGE,
      SEVEN_DAYS_SECONDS,
      gh,
    );

    expect(first).toEqual({
      number: 1,
      url: "https://github.com/corekraft/kore/issues/1",
    });
    expect(second).toBeUndefined();
    expect(store.tickets).toHaveLength(1);
    expect(store.tickets[0]?.body).toContain(MARKER);
  });
});
