import { beforeEach, describe, expect, it, vi } from "vitest";
import { rateLimited } from "./github-rate.js";
import { repositoryGraphql } from "./github-graphql.js";
import { failed, fakeRunner, ok } from "./ledger-support.js";

vi.mock("./github-rate.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./github-rate.js")>()),
  rateLimited: vi.fn(),
}));

const SELECTION = 'c0: object(oid: "abc") { oid }';
const answered = (stdout: string) => ({ code: 1, stdout, stderr: "" });

beforeEach(() => {
  vi.mocked(rateLimited).mockResolvedValue("rate limited");
});

describe("repositoryGraphql: one read-only query against the repository", () => {
  it("sends one query for the repository's owner and name and returns its repository object", async () => {
    const runner = fakeRunner();
    runner.run.mockResolvedValue(
      ok('{"data":{"repository":{"c0":{"oid":"abc"}}}}'),
    );
    expect(
      await repositoryGraphql(
        runner,
        "the commits",
        "corekraft/kore",
        SELECTION,
      ),
    ).toEqual({ c0: { oid: "abc" } });
    const [command, args] = runner.run.mock.calls[0] ?? [];
    expect(command).toBe("gh");
    expect(args?.slice(0, 2)).toEqual(["api", "graphql"]);
    expect(args).toContain("owner=corekraft");
    expect(args).toContain("name=kore");
    expect(args?.join("\n")).toContain(SELECTION);
    expect(args?.join("\n")).not.toContain("mutation");
  });

  it("names the failed read and its stderr, and says how to check gh", async () => {
    const runner = fakeRunner();
    runner.run.mockResolvedValue(failed(1, "boom"));
    expect(
      await repositoryGraphql(
        runner,
        "the commits",
        "corekraft/kore",
        SELECTION,
      ),
    ).toBe(
      "gh the commits failed: boom. Is gh installed and logged in (gh auth status)?",
    );
    expect(rateLimited).not.toHaveBeenCalled();
  });

  it("answers a rate limit error type with the rate limit message", async () => {
    const runner = fakeRunner();
    runner.run.mockResolvedValue(
      answered('{"errors":[{"type":"RATE_LIMITED","message":"slow down"}]}'),
    );
    expect(
      await repositoryGraphql(
        runner,
        "the commits",
        "corekraft/kore",
        SELECTION,
      ),
    ).toBe("rate limited");
  });
});

describe("repositoryGraphql: the quota a rate limit names", () => {
  it("names the GraphQL quota when a RATE_LIMITED error comes back, since that is the quota the query spends", async () => {
    const runner = fakeRunner();
    runner.run.mockResolvedValue(
      answered('{"errors":[{"type":"RATE_LIMITED","message":"slow down"}]}'),
    );
    await repositoryGraphql(runner, "the commits", "corekraft/kore", SELECTION);
    expect(rateLimited).toHaveBeenCalledWith(
      { runner, refresh: expect.any(Function) },
      "the commits",
      "graphql",
    );
  });

  it("names the GraphQL quota when gh reports a rate limit in its text", async () => {
    const runner = fakeRunner();
    runner.run.mockResolvedValue({
      code: 1,
      stdout: "",
      stderr: "gh: API rate limit exceeded (HTTP 403)",
    });
    await repositoryGraphql(runner, "the commits", "corekraft/kore", SELECTION);
    expect(rateLimited).toHaveBeenCalledWith(
      { runner, refresh: expect.any(Function) },
      "the commits",
      "graphql",
    );
  });
});

describe("repositoryGraphql: GraphQL errors and unreadable answers", () => {
  it("refuses GraphQL errors, naming each message, rather than returning a partial answer", async () => {
    const runner = fakeRunner();
    runner.run.mockResolvedValue(
      answered(
        '{"data":{"repository":null},"errors":[{"message":"Could not resolve to a Repository"}]}',
      ),
    );
    expect(
      await repositoryGraphql(
        runner,
        "the commits",
        "corekraft/kore",
        SELECTION,
      ),
    ).toBe(
      "gh the commits could not be read: Could not resolve to a Repository. Check gh auth status, then rerun.",
    );
  });

  it.each([
    ["not JSON", "not json"],
    ["JSON with no repository", '{"data":{}}'],
  ])(
    "refuses an answer that is %s, rather than reading it as empty",
    async (_, stdout) => {
      const runner = fakeRunner();
      runner.run.mockResolvedValue(ok(stdout));
      expect(
        await repositoryGraphql(
          runner,
          "the commits",
          "corekraft/kore",
          SELECTION,
        ),
      ).toBe(
        "gh the commits printed an answer the harness cannot read; rerun the command, and if it repeats, check gh auth status.",
      );
    },
  );
});

describe("repositoryGraphql: an item that is not found", () => {
  it("names the item GitHub could not resolve, and says to check the number and the repository", async () => {
    const runner = fakeRunner();
    runner.run.mockResolvedValue(
      answered(
        '{"data":{"repository":{"i0":null}},"errors":[{"type":"NOT_FOUND","message":"Could not resolve to an issue or pull request with the number of 9999."}]}',
      ),
    );
    expect(
      await repositoryGraphql(
        runner,
        "the listed items starting at #9999",
        "corekraft/kore",
        SELECTION,
      ),
    ).toBe(
      "gh the listed items starting at #9999 could not find what it lists: Could not resolve to an issue or pull request with the number of 9999. Check the number and the repository, then rerun.",
    );
  });
});
