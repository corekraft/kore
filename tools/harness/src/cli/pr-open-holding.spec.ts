import { beforeEach, describe, expect, it, vi } from "vitest";
import { HoldingError, secretIn } from "../holding/index.js";
import { JudgeError } from "../judge/index.js";
import { openedBody } from "./pr-author-marker.js";
import { checkedOpenedBody } from "./pr-open-holding.js";

vi.mock("../holding/index.js", () => ({
  HoldingError: class extends Error {},
  secretIn: vi.fn(),
}));
vi.mock("./pr-author-marker.js", () => ({ openedBody: vi.fn() }));

const answer = (stdout: string, code = 0) => ({ stdout, stderr: "bad", code });

function world(
  options: Record<string, string> = { title: "feat: a result" },
  log = answer("1234567\n"),
) {
  const run = vi.fn((_command: string, _args: readonly string[]) =>
    Promise.resolve(log),
  );
  const deps = { runner: { run }, root: () => Promise.resolve("/repo") };
  return { context: { options, deps } as never, run, runner: deps.runner };
}

const open = (context: never) =>
  checkedOpenedBody(context, "Summary.\n", "0030");

describe("checkedOpenedBody", () => {
  beforeEach(() => {
    vi.mocked(openedBody).mockReset();
    vi.mocked(openedBody).mockImplementation((_context, body) =>
      Promise.resolve(`SIGNED\n${body}`),
    );
    vi.mocked(secretIn).mockReset();
    vi.mocked(secretIn).mockResolvedValue(undefined);
  });

  it("returns the signed body of the text and the idea", async () => {
    const { context } = world();

    await expect(open(context)).resolves.toBe("SIGNED\nSummary.\n");
    expect(openedBody).toHaveBeenCalledWith(context, "Summary.\n", "0030");
  });

  it("asks git for a holding commit on the head that becomes the pull request", async () => {
    const { context, run } = world({ head: "my-branch" });

    await open(context);

    expect(run.mock.calls[0]?.[1]).toEqual([
      "log",
      "--format=%H",
      "--grep=^Holding commit: ",
      "origin/main..my-branch",
    ]);
  });

  it("does not scan a branch with no holding commit", async () => {
    const { context } = world({}, answer(""));

    await open(context);

    expect(secretIn).not.toHaveBeenCalled();
  });

  it("scans the title and the signed body of a branch with a holding commit", async () => {
    const { context, run, runner } = world();

    await open(context);

    expect(run.mock.calls[0]?.[1]).toContain("origin/main..HEAD");
    expect(secretIn).toHaveBeenCalledWith(runner, "/repo", [
      { where: "The title of the pull request", text: "feat: a result" },
      { where: "The body of the pull request", text: "SIGNED\nSummary.\n" },
    ]);
  });

  it("hands over no body when the scan flags a text, and says what to do", async () => {
    vi.mocked(secretIn).mockResolvedValue("The title holds a secret.");

    await expect(open(world().context)).rejects.toThrow(
      "The title holds a secret. Nothing was posted. Remove it, then rerun `harness pr open`.",
    );
  });

  it("refuses with the reason of a scan that could not run", async () => {
    vi.mocked(secretIn).mockRejectedValue(new HoldingError("No trufflehog."));

    const refused = open(world().context);

    await expect(refused).rejects.toThrow("No trufflehog.");
    await expect(refused).rejects.toBeInstanceOf(JudgeError);
  });

  it("refuses when git cannot list the commits, and says what to fetch", async () => {
    const { context } = world({}, answer("", 128));

    await expect(open(context)).rejects.toThrow(
      "`git log origin/main..HEAD` failed: bad. Run `git fetch origin main`",
    );
  });
});
