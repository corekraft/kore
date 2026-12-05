import { beforeEach, describe, expect, it, vi } from "vitest";
import { publishOutcome } from "./publish.js";

const TARGET = { number: "12", repo: "corekraft/kore" };
const OUTCOME = {
  idea: "0130",
  result: "confirmed" as const,
  marker: "<!-- outcome idea=0130 -->",
  comment: "sender: the main session\n\n<!-- outcome idea=0130 -->\n",
};

function runnerReplying(commentBodies: string[]) {
  const run = vi.fn((_cmd: string, args: string[]) => {
    if (args[0] === "issue" && args[1] === "view") {
      return Promise.resolve({
        code: 0,
        stdout: JSON.stringify({
          state: "OPEN",
          labels: [],
          comments: commentBodies.map((body) => ({ body })),
        }),
        stderr: "",
      });
    }
    return Promise.resolve({ code: 0, stdout: "", stderr: "" });
  });
  return { run };
}

function postedComments(run: ReturnType<typeof runnerReplying>["run"]) {
  return run.mock.calls.filter(
    ([, args]) => args[0] === "issue" && args[1] === "comment",
  );
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("publishOutcome with the authors' bodies", () => {
  it("counts the outcome as posted when the trusted bodies carry its marker, and posts nothing", async () => {
    const runner = runnerReplying([]);
    const authored = vi.fn(() =>
      Promise.resolve([OUTCOME.marker + " posted by the writer"]),
    );

    await publishOutcome(runner, "/repo", TARGET, OUTCOME, authored);

    expect(authored).toHaveBeenCalledWith("corekraft/kore", 12);
    expect(postedComments(runner.run)).toHaveLength(0);
  });

  it("posts the outcome when the trusted bodies lack its marker, even if an untrusted comment carries it", async () => {
    const runner = runnerReplying([OUTCOME.marker]);
    const authored = vi.fn(() => Promise.resolve(["an unrelated note"]));

    await publishOutcome(runner, "/repo", TARGET, OUTCOME, authored);

    expect(postedComments(runner.run)).toHaveLength(1);
  });

  it("reads the view's own comments when no authors' read is given, as before", async () => {
    const runner = runnerReplying([OUTCOME.marker]);

    await publishOutcome(runner, "/repo", TARGET, OUTCOME);

    expect(postedComments(runner.run)).toHaveLength(0);
  });

  it("reads the view's own comments when the authors' read gives no bodies, which is the flag off", async () => {
    const runner = runnerReplying([OUTCOME.marker]);
    const authored = vi.fn(() => Promise.resolve(undefined));

    await publishOutcome(runner, "/repo", TARGET, OUTCOME, authored);

    expect(postedComments(runner.run)).toHaveLength(0);
  });
});
