import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Kind, LedgerEvent } from "../ledger/index.js";
import { githubCallers, TOP_CALLERS } from "./github-callers.js";
import { time } from "./github-waits.js";
import { inWindow } from "./scope.js";

vi.mock("./github-waits.js");
vi.mock("./scope.js");

const SPAN: [number, number] = [100, 1000];

const ev = (
  at: number,
  kind: Kind,
  extra: Partial<LedgerEvent> = {},
): LedgerEvent =>
  ({
    schema: 1,
    id: String(at),
    source: "claude",
    kind,
    occurredAt: new Date(at).toISOString(),
    recordedAt: new Date(at).toISOString(),
    ...extra,
  }) as LedgerEvent;

const call = (at: number, label: string, extra: Partial<LedgerEvent> = {}) =>
  ev(at, "github.call", { label, ...extra });

beforeEach(() => {
  vi.mocked(time).mockImplementation((e) => Number(e.id));
  vi.mocked(inWindow).mockImplementation(([s, e], at) => at >= s && at < e);
});

describe("githubCallers: the gh calls a window's sessions made", () => {
  it("counts only github.call events that fall inside the window", () => {
    const events = [
      call(50, "pr checks"),
      call(200, "pr checks"),
      call(1000, "pr checks"),
      ev(300, "tool.end"),
    ];

    expect(githubCallers(events, SPAN)).toMatchObject({
      requests: 1,
      callers: [{ role: null, command: "pr checks", requests: 1 }],
    });
  });

  it("ranks callers by request count, each with the role and command that made them", () => {
    const events = [
      call(200, "pr checks", { role: "writer" }),
      call(210, "pr checks", { role: "writer" }),
      call(220, "pr checks", { role: "writer" }),
      call(230, "api repos/:number", { role: "reviewer" }),
    ];

    expect(githubCallers(events, SPAN).callers).toEqual([
      { role: "writer", command: "pr checks", requests: 3 },
      { role: "reviewer", command: "api repos/:number", requests: 1 },
    ]);
  });

  it("keeps the largest callers and no more than the top-caller limit", () => {
    const events = Array.from({ length: 12 }, (_, i) =>
      Array.from({ length: 12 - i }, (_unused, n) =>
        call(200 + i * 20 + n, `command ${i}`, { role: "writer" }),
      ),
    ).flat();

    const { callers } = githubCallers(events, SPAN);

    expect(TOP_CALLERS).toBe(10);
    expect(callers).toHaveLength(10);
    expect(callers[0]).toEqual({
      role: "writer",
      command: "command 0",
      requests: 12,
    });
    expect(callers[9]).toEqual({
      role: "writer",
      command: "command 9",
      requests: 3,
    });
  });
});

describe("githubCallers: the order of callers", () => {
  it("orders callers with equal counts by role, then command, so the order repeats on every run", () => {
    const events = [
      call(200, "pr view", { role: "writer" }),
      call(210, "pr checks", { role: "reviewer" }),
      call(220, "api x", { role: "writer" }),
    ];

    expect(githubCallers(events, SPAN).callers).toEqual([
      { role: "reviewer", command: "pr checks", requests: 1 },
      { role: "writer", command: "api x", requests: 1 },
      { role: "writer", command: "pr view", requests: 1 },
    ]);
  });

  it("gives a call from a session with no role a null role, not an invented name", () => {
    expect(githubCallers([call(200, "pr view")], SPAN).callers).toEqual([
      { role: null, command: "pr view", requests: 1 },
    ]);
  });
});

describe("githubCallers: the merged pull requests", () => {
  it("lists each merged pull request in the window with the requests attributed to it, zero included", () => {
    const events = [
      ev(150, "pr.linked", { number: 7, agent: "w7" }),
      ev(160, "pr.linked", { number: 8, agent: "w8" }),
      ev(500, "pr.merged", { number: 7 }),
      ev(600, "pr.merged", { number: 8 }),
      ev(2000, "pr.merged", { number: 9 }),
      call(200, "pr checks", { agent: "w7" }),
      call(210, "pr checks", { agent: "w7" }),
    ];

    expect(githubCallers(events, SPAN).pulls).toEqual([
      { number: 7, requests: 2 },
      { number: 8, requests: 0 },
    ]);
  });

  it("attributes a call to the pull request its agent linked most recently before the call", () => {
    const events = [
      ev(150, "pr.linked", { number: 7, agent: "w" }),
      ev(300, "pr.linked", { number: 8, agent: "w" }),
      ev(500, "pr.merged", { number: 7 }),
      ev(600, "pr.merged", { number: 8 }),
      call(200, "pr checks", { agent: "w" }),
      call(320, "pr checks", { agent: "w" }),
      call(400, "pr checks", { agent: "w" }),
    ];

    expect(githubCallers(events, SPAN).pulls).toEqual([
      { number: 7, requests: 1 },
      { number: 8, requests: 2 },
    ]);
  });

  it("leaves a call unattributed when its agent's latest linked pull request did not merge in the window", () => {
    const events = [
      ev(150, "pr.linked", { number: 7, agent: "w" }),
      call(200, "pr checks", { agent: "w" }),
    ];

    expect(githubCallers(events, SPAN)).toMatchObject({
      pulls: [],
      unattributed: 1,
    });
  });
});

describe("githubCallers: attribution limits", () => {
  it("credits a call to a pull request linked before the window opens", () => {
    const events = [
      ev(50, "pr.linked", { number: 7, agent: "w" }),
      ev(500, "pr.merged", { number: 7 }),
      call(200, "pr checks", { agent: "w" }),
    ];

    expect(githubCallers(events, SPAN).pulls).toEqual([
      { number: 7, requests: 1 },
    ]);
  });

  it("leaves a call with no agent unattributed, since no link can name it", () => {
    const events = [
      ev(150, "pr.linked", { number: 7, agent: "w" }),
      ev(500, "pr.merged", { number: 7 }),
      call(200, "pr checks"),
    ];

    expect(githubCallers(events, SPAN)).toMatchObject({
      pulls: [{ number: 7, requests: 0 }],
      unattributed: 1,
    });
  });
});

describe("githubCallers: the totals", () => {
  it("does not list a pull request that merged outside the window", () => {
    const events = [
      ev(150, "pr.linked", { number: 7, agent: "w" }),
      ev(2000, "pr.merged", { number: 7 }),
      call(200, "pr checks", { agent: "w" }),
    ];

    expect(githubCallers(events, SPAN).pulls).toEqual([]);
  });

  it("accounts for every request: the pull requests' counts and the unattributed count add up to the requests", () => {
    const events = [
      ev(150, "pr.linked", { number: 7, agent: "w" }),
      ev(500, "pr.merged", { number: 7 }),
      call(200, "pr checks", { agent: "w" }),
      call(210, "pr checks"),
      call(220, "api x", { agent: "other" }),
    ];

    const figures = githubCallers(events, SPAN);
    const attributed = figures.pulls.reduce((sum, p) => sum + p.requests, 0);

    expect(figures.requests).toBe(3);
    expect(attributed + figures.unattributed).toBe(figures.requests);
  });
});
