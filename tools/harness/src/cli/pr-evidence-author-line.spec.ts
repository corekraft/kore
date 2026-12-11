import { beforeEach, describe, expect, it, vi } from "vitest";
import { JudgeError } from "../judge/index.js";
import { contextWith } from "./command-support.js";
import { repoOf } from "./judge-shared.js";
import { evidenceSigned, writerAuthorOf } from "./pr-author-marker.js";
import { writerLineOnBody } from "./pr-evidence-author-line.js";

vi.mock("./judge-shared.js", () => ({ repoOf: vi.fn() }));
vi.mock("./pr-author-marker.js", () => ({
  writerAuthorOf: vi.fn(),
  evidenceSigned: vi.fn(),
}));

const WRITER = { session: "w1", model: "claude-haiku-5-5" };
const ENV = {
  KORE_ROLE: "writer",
  KORE_AGENT: "w1",
  KORE_MODEL: "claude-haiku-5-5",
};
const OLD = "sender: writer w1 (pr open)\nSummary.\n";
const SIGNED = "sender: writer w1 (pr evidence)\nMARK\nSummary.\n";

const run = vi.fn<(...args: unknown[]) => Promise<unknown>>();
const context = contextWith({
  env: ENV,
  runner: { run },
  root: () => Promise.resolve("/repo"),
});

const reply = (code: number, stdout = "", stderr = "") => ({
  code,
  stdout,
  stderr,
});

const isArgs = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

const editCalls = () =>
  run.mock.calls.filter(([, args]) => isArgs(args) && args[1] === "edit");

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(repoOf).mockResolvedValue("corekraft/kore");
  vi.mocked(writerAuthorOf).mockResolvedValue(WRITER);
  vi.mocked(evidenceSigned).mockReturnValue({ body: SIGNED });
  run.mockResolvedValueOnce(reply(0, JSON.stringify({ body: OLD })));
  run.mockResolvedValueOnce(reply(0));
});

describe("writerLineOnBody writes the writer's signed body, with its author line", () => {
  it("signs the PR body the way a host run does, then writes the signed body", async () => {
    await writerLineOnBody(context, 2192);

    expect(evidenceSigned).toHaveBeenCalledWith(ENV, OLD, WRITER);
    expect(run).toHaveBeenNthCalledWith(
      1,
      "gh",
      ["pr", "view", "2192", "--repo", "corekraft/kore", "--json", "body"],
      { cwd: "/repo" },
    );
    expect(editCalls()).toEqual([
      [
        "gh",
        ["pr", "edit", "2192", "--repo", "corekraft/kore", "--body-file", "-"],
        { cwd: "/repo", input: SIGNED },
      ],
    ]);
  });

  it("writes nothing when signing leaves the body as it is", async () => {
    vi.mocked(evidenceSigned).mockReturnValue({ body: OLD });

    await writerLineOnBody(context, 2192);

    expect(editCalls()).toEqual([]);
  });

  it("reads and signs nothing for a session that is not a writer", async () => {
    vi.mocked(writerAuthorOf).mockResolvedValue(undefined);

    await writerLineOnBody(context, 2192);

    expect(run).not.toHaveBeenCalled();
    expect(evidenceSigned).not.toHaveBeenCalled();
  });

  it("refuses with the signer's reason, and writes nothing", async () => {
    vi.mocked(evidenceSigned).mockReturnValue({
      error: "The body has a line of guardrail approval syntax.",
    });

    await expect(writerLineOnBody(context, 2192)).rejects.toThrow(
      new JudgeError("The body has a line of guardrail approval syntax."),
    );
    expect(editCalls()).toEqual([]);
  });

  it("refuses with the reason when gh cannot read the body, and writes nothing", async () => {
    run.mockReset();
    run.mockResolvedValueOnce(reply(1, "", "no PR"));

    await expect(writerLineOnBody(context, 2192)).rejects.toThrow(
      new JudgeError(
        "gh pr view failed for PR #2192: no PR. Check `gh auth status`, then rerun harness pr evidence.",
      ),
    );
    expect(editCalls()).toEqual([]);
  });

  it("refuses with the reason when gh cannot write the body", async () => {
    run.mockReset();
    run.mockResolvedValueOnce(reply(0, JSON.stringify({ body: OLD })));
    run.mockResolvedValueOnce(reply(1, "", "forbidden"));

    await expect(writerLineOnBody(context, 2192)).rejects.toThrow(
      new JudgeError(
        "gh pr edit failed for PR #2192: forbidden. Check `gh auth status`, then rerun harness pr evidence.",
      ),
    );
  });
});

describe("writerLineOnBody refuses a PR view it cannot read", () => {
  it("refuses gh output that is not JSON, and writes nothing", async () => {
    run.mockReset();
    run.mockResolvedValueOnce(reply(0, "nope"));

    await expect(writerLineOnBody(context, 2192)).rejects.toThrow(
      new JudgeError(
        "gh returned unreadable output for PR #2192. Check `gh auth status`, then rerun harness pr evidence.",
      ),
    );
    expect(editCalls()).toEqual([]);
  });

  it("refuses a PR view that carries no body text, and writes nothing", async () => {
    run.mockReset();
    run.mockResolvedValueOnce(reply(0, "{}"));

    await expect(writerLineOnBody(context, 2192)).rejects.toThrow(
      new JudgeError(
        "gh returned no body for PR #2192. Check `gh auth status`, then rerun harness pr evidence.",
      ),
    );
    expect(editCalls()).toEqual([]);
  });
});
