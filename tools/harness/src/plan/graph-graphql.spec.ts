import { describe, expect, it, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { clean, send, type Reader } from "./graph-graphql.js";
import { GraphReadError } from "./graph-read-shared.js";

vi.mock("./graph-read-shared.js", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("./graph-read-shared.js")>();
  return {
    GraphReadError: actual.GraphReadError,
    record: vi.fn((value: unknown) =>
      typeof value === "object" && value !== null && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : undefined,
    ),
    unreadable: vi.fn(
      (what: string) =>
        new actual.GraphReadError(
          `gh returned an unreadable answer for ${what}; rerun the command.`,
        ),
    ),
  };
});

const QUERY = "query { repository { id } }";
const WHAT = "the open issues";
const RATE_LIMIT =
  "GitHub's API rate limit is used up, so the graph cannot be read yet. Wait for it to reset (`gh api rate_limit` shows when), then rerun.";

const reader = (run: Runner["run"]): Reader => ({
  runner: { run: vi.fn(run) },
  repo: "corekraft/kore",
  owner: "corekraft",
  name: "kore",
});

const replyWith = (result: RunResult) => () => Promise.resolve(result);
const json = (value: unknown, code = 0, stderr = ""): RunResult => ({
  stdout: JSON.stringify(value),
  stderr,
  code,
});

describe("send asks GraphQL, read-only, with the owner, name and variables", () => {
  it("passes the query and each variable as gh api graphql fields", async () => {
    const run = vi.fn(replyWith(json({ data: { ok: true } })));
    await send(reader(run), QUERY, { cursor: "c100" }, WHAT);
    expect(run).toHaveBeenCalledWith("gh", [
      "api",
      "graphql",
      "-f",
      `query=${QUERY}`,
      "-f",
      "owner=corekraft",
      "-f",
      "name=kore",
      "-f",
      "cursor=c100",
    ]);
  });

  it("returns the data and errors of a clean answer", async () => {
    const r = reader(replyWith(json({ data: { ok: true } })));
    expect(await send(r, QUERY, {}, WHAT)).toEqual({
      data: { ok: true },
      errors: [],
    });
  });

  it("returns GraphQL errors on a non-zero exit, so a caller can read a NOT_FOUND from them", async () => {
    const errors = [
      { type: "NOT_FOUND", path: ["repository", "i0"], message: "gone" },
    ];
    const r = reader(
      replyWith(
        json(
          { data: { repository: { i0: null } }, errors },
          1,
          "gh: gone (HTTP 200)",
        ),
      ),
    );
    expect(await send(r, QUERY, {}, WHAT)).toEqual({
      data: { repository: { i0: null } },
      errors,
    });
  });
});

describe("send reports a failed read, and never mistakes an issue body for a rate limit", () => {
  it("says the rate limit is used up when gh reports it on the exit code", async () => {
    const r = reader(
      replyWith({
        stdout: "",
        stderr: "gh: API rate limit exceeded (HTTP 403)",
        code: 1,
      }),
    );
    await expect(send(r, QUERY, {}, WHAT)).rejects.toThrow(RATE_LIMIT);
  });

  it("says the rate limit is used up when GraphQL answers RATE_LIMITED", async () => {
    const r = reader(
      replyWith(
        json(
          {
            data: null,
            errors: [{ type: "RATE_LIMITED", message: "slow down" }],
          },
          1,
        ),
      ),
    );
    await expect(send(r, QUERY, {}, WHAT)).rejects.toThrow(RATE_LIMIT);
  });

  it("does not read an issue body that mentions a rate limit as a rate limit", async () => {
    const body = { data: { body: "the rate limit is a known issue" } };
    const r = reader(replyWith(json(body)));
    expect(await send(r, QUERY, {}, WHAT)).toEqual({
      data: { body: "the rate limit is a known issue" },
      errors: [],
    });
  });

  it("carries gh's stderr when the call fails with no GraphQL answer", async () => {
    const r = reader(
      replyWith({ stdout: "", stderr: "gh: Could not resolve\n", code: 1 }),
    );
    await expect(send(r, QUERY, {}, WHAT)).rejects.toThrow(
      "gh could not read the open issues: gh: Could not resolve. Check `gh auth status`, then rerun.",
    );
  });

  it("says there was no output when the call fails silently", async () => {
    const r = reader(replyWith({ stdout: "", stderr: "", code: 1 }));
    await expect(send(r, QUERY, {}, WHAT)).rejects.toThrow(
      "gh could not read the open issues: no output. Check `gh auth status`, then rerun.",
    );
  });

  it("refuses a clean exit whose answer is not JSON", async () => {
    const r = reader(replyWith({ stdout: "<html>", stderr: "", code: 0 }));
    await expect(send(r, QUERY, {}, WHAT)).rejects.toThrow(
      "gh returned an unreadable answer for the open issues; rerun the command.",
    );
  });
});

describe("clean turns a GraphQL answer into its data, or says why it cannot", () => {
  it("returns the data when there are no errors", () => {
    expect(clean({ data: { ok: true }, errors: [] }, WHAT)).toEqual({
      ok: true,
    });
  });

  it("names every GraphQL error by its message", () => {
    expect(() =>
      clean(
        {
          data: undefined,
          errors: [{ message: "first" }, { message: "second" }],
        },
        WHAT,
      ),
    ).toThrow(
      new GraphReadError(
        "gh could not read the open issues: first; second. Check `gh auth status`, then rerun.",
      ),
    );
  });

  it("says an error with no message is unnamed, rather than printing an object", () => {
    expect(() =>
      clean({ data: undefined, errors: [{ type: "X" }] }, WHAT),
    ).toThrow(
      "gh could not read the open issues: an unnamed error. Check `gh auth status`, then rerun.",
    );
  });

  it("refuses an answer with neither data nor errors", () => {
    expect(() => clean({ data: undefined, errors: [] }, WHAT)).toThrow(
      "gh returned an unreadable answer for the open issues; rerun the command.",
    );
  });
});
