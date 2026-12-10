import { beforeEach, describe, expect, it, vi } from "vitest";
import { IdeaError } from "../idea/index.js";
import { closingReferences, JudgeError, localFlagOn } from "../judge/index.js";
import { contextOf, REPO, ROOT } from "./judge-command-support.js";
import { planTickets, TICKET_CLOSE_FLAG } from "./judge-merge-tickets.js";

const { ideaGet } = vi.hoisted(() => ({ ideaGet: vi.fn() }));

vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  closingReferences: vi.fn(),
  localFlagOn: vi.fn(),
}));
vi.mock("../idea/index.js", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  IdeaRepository: class {
    get = ideaGet;
  },
}));

const FS = { marker: "fs" };
const CLOCK = { now: () => new Date("2026-01-02T03:04:05Z") };

function contextWithBody(body: string) {
  const ctx = contextOf("42", {}, false, { fs: FS, clock: CLOCK });
  ctx.run.mockImplementation(async (_cmd: string, args: string[]) =>
    args[0] === "pr"
      ? { code: 0, stdout: JSON.stringify({ body }), stderr: "" }
      : { code: 0, stdout: "", stderr: "" },
  );
  return ctx;
}

beforeEach(() => {
  vi.mocked(localFlagOn).mockResolvedValue(true);
  vi.mocked(closingReferences).mockReturnValue([]);
  ideaGet.mockReset();
});

describe("planTickets reads nothing while the judge-close-tickets flag is off", () => {
  it("returns no plan, and reads no PR body and no idea", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(false);
    const { context, run } = contextWithBody("Closes #4598");

    expect(await planTickets(context, ROOT, REPO, 42, "0079")).toBeUndefined();
    expect(localFlagOn).toHaveBeenCalledWith(FS, ROOT, TICKET_CLOSE_FLAG);
    expect(run).not.toHaveBeenCalled();
    expect(ideaGet).not.toHaveBeenCalled();
  });
});

describe("planTickets plans the tickets a pull request closes", () => {
  it("reads the PR body from gh in the repository the PR merges in", async () => {
    const { context, run } = contextWithBody("Closes #4598");

    await planTickets(context, ROOT, REPO, 42, undefined);
    expect(run).toHaveBeenCalledWith(
      "gh",
      ["pr", "view", "42", "--repo", REPO, "--json", "body"],
      { cwd: ROOT },
    );
    expect(closingReferences).toHaveBeenCalledWith("Closes #4598");
  });

  it("refuses before the merge when gh cannot read the PR body", async () => {
    const { context, run } = contextOf("42", {}, false, { fs: FS });
    run.mockResolvedValue({ code: 1, stdout: "", stderr: "rate limited\n" });

    const error = await planTickets(context, ROOT, REPO, 42, undefined).catch(
      (caught: unknown) => caught,
    );
    expect(error).toBeInstanceOf(JudgeError);
    expect((error as Error).message).toBe(
      "gh could not read the body of PR #42, so its tickets are not known: rate limited. Check `gh auth status`, then rerun `harness judge merge 42`.",
    );
  });

  it("plans each closed ticket in the PR's own repository when a reference names none", async () => {
    const { context } = contextWithBody("Closes #4598");
    vi.mocked(closingReferences).mockReturnValue([{ number: 4598 }]);

    expect(await planTickets(context, ROOT, REPO, 42, undefined)).toEqual({
      repo: REPO,
      refs: [{ repo: REPO, number: 4598 }],
      idea: undefined,
    });
  });

  it("plans a reference in another repository under that repository's name", async () => {
    const { context } = contextWithBody("Closes corekraft/undercurrent#7");
    vi.mocked(closingReferences).mockReturnValue([
      { repo: "corekraft/undercurrent", number: 7 },
    ]);

    const plan = await planTickets(context, ROOT, REPO, 42, undefined);
    expect(plan?.refs).toEqual([{ repo: "corekraft/undercurrent", number: 7 }]);
  });

  it("plans nothing to close for a body that names no closing keyword", async () => {
    const { context } = contextWithBody("Refs #4598");

    const plan = await planTickets(context, ROOT, REPO, 42, undefined);
    expect(plan?.refs).toEqual([]);
  });

  it("drops a repeated reference, so each ticket is closed once", async () => {
    const { context } = contextWithBody("Closes #4598\nFixes #4598");
    vi.mocked(closingReferences).mockReturnValue([
      { number: 4598 },
      { number: 4598 },
    ]);

    const plan = await planTickets(context, ROOT, REPO, 42, undefined);
    expect(plan?.refs).toEqual([{ repo: REPO, number: 4598 }]);
  });
});

describe("planTickets refuses a PR body it cannot read, before the merge", () => {
  it("refuses when gh returns output that is not JSON, after its one read", async () => {
    const { context, run } = contextOf("42", {}, false, { fs: FS });
    run.mockResolvedValue({ code: 0, stdout: "<html>", stderr: "" });

    const error = await planTickets(context, ROOT, REPO, 42, undefined).catch(
      (caught: unknown) => caught,
    );
    expect(run).toHaveBeenCalledTimes(1);
    expect(run.mock.calls[0]?.[1]).toContain("view");
    expect(error).toBeInstanceOf(JudgeError);
    expect((error as Error).message).toBe(
      "gh could not read the body of PR #42, so its tickets are not known: gh returned unreadable output. Check `gh auth status`, then rerun `harness judge merge 42`.",
    );
  });
});

describe("planTickets finds the idea's own ticket before the merge", () => {
  it("reads the idea's ticket from its record, as a number or as a link", async () => {
    const { context } = contextWithBody("Closes #5");
    ideaGet.mockResolvedValue({ issue: "5" });
    const numbered = await planTickets(context, ROOT, REPO, 42, "0079");
    expect(ideaGet).toHaveBeenCalledWith("0079");
    expect(numbered?.idea?.ticket).toEqual({ repo: REPO, number: 5 });

    ideaGet.mockResolvedValue({
      issue: "https://github.com/corekraft/undercurrent/issues/9",
    });
    const linked = await planTickets(context, ROOT, REPO, 42, "0079");
    expect(linked?.idea?.ticket).toEqual({
      repo: "corekraft/undercurrent",
      number: 9,
    });
  });

  it("has no idea ticket when the idea's record names no issue", async () => {
    const { context } = contextWithBody("");
    ideaGet.mockResolvedValue({ issue: undefined });

    const plan = await planTickets(context, ROOT, REPO, 42, "0079");
    expect(plan?.idea).toEqual({ name: "0079", ticket: undefined });
  });

  it("refuses before the merge when the Idea line names an idea it cannot read", async () => {
    const { context } = contextWithBody("Closes #5");
    ideaGet.mockRejectedValue(new IdeaError('No idea matches "0079".'));

    const error = await planTickets(context, ROOT, REPO, 42, "0079").catch(
      (caught: unknown) => caught,
    );
    expect(error).toBeInstanceOf(JudgeError);
    expect((error as Error).message).toBe(
      'PR #42 was not merged: its Idea line names 0079, and that idea could not be read: No idea matches "0079". Fix the Idea line, then rerun `harness judge merge 42`.',
    );
  });

  it("reads a #<n> Idea as the idea's own ticket, without reading an idea", async () => {
    const { context } = contextWithBody("Closes #193");

    const plan = await planTickets(context, ROOT, REPO, 42, "#193");
    expect(ideaGet).not.toHaveBeenCalled();
    expect(plan?.idea).toEqual({
      name: "#193",
      ticket: { repo: REPO, number: 193 },
    });
  });

  it("rethrows a failure that is not an idea error, unchanged", async () => {
    const { context } = contextWithBody("Closes #5");
    const disk = new Error("EACCES: permission denied");
    ideaGet.mockRejectedValue(disk);

    await expect(planTickets(context, ROOT, REPO, 42, "0079")).rejects.toBe(
      disk,
    );
  });

  it("refuses before the merge when the idea's issue is neither a number nor a link", async () => {
    const { context } = contextWithBody("Closes #5");
    ideaGet.mockResolvedValue({ issue: "four" });

    const error = await planTickets(context, ROOT, REPO, 42, "0079").catch(
      (caught: unknown) => caught,
    );
    expect(error).toBeInstanceOf(JudgeError);
    expect((error as Error).message).toBe(
      'PR #42 was not merged: idea 0079 records its issue as "four", which is not an issue number or link. Set it to e.g. 123 or https://github.com/<owner>/<repo>/issues/123, then rerun `harness judge merge 42`.',
    );
  });
});
