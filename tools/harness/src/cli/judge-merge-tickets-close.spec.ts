import { beforeEach, describe, expect, it, vi } from "vitest";
import { IdeaError } from "../idea/index.js";
import { contextOf, REPO, ROOT } from "./judge-command-support.js";
import { closeTickets, type TicketPlan } from "./judge-merge-tickets.js";

const { ideaList } = vi.hoisted(() => ({ ideaList: vi.fn() }));

vi.mock("../idea/index.js", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  IdeaRepository: class {
    list = ideaList;
  },
}));

beforeEach(() => {
  ideaList.mockReset();
});

const FS = { marker: "fs" };
const TICKET = "https://github.com/corekraft/kore/issues/4598";
const CLOSE_4598 =
  "gh issue close 4598 --repo corekraft/kore --reason completed";

function planOf(
  refs: { repo?: string; number: number }[],
  idea?: TicketPlan["idea"],
): TicketPlan {
  return {
    repo: REPO,
    refs: refs.map((ref) => ({ repo: ref.repo ?? REPO, number: ref.number })),
    idea,
  };
}

function viewReturns(state: string, title = "A merge leaves it open") {
  return {
    code: 0,
    stdout: JSON.stringify({ state, title }),
    stderr: "",
  };
}

describe("closeTickets closes each open ticket the PR closes", () => {
  it("closes an open ticket with gh issue close, for the reason completed", async () => {
    const { context, run } = contextOf("42", {}, false, { fs: FS });
    run.mockImplementation(async (_cmd: string, args: string[]) =>
      args[1] === "view"
        ? viewReturns("OPEN")
        : { code: 0, stdout: "", stderr: "" },
    );

    const outcome = await closeTickets(
      context,
      ROOT,
      planOf([{ number: 4598 }]),
    );
    expect(run).toHaveBeenCalledWith(
      "gh",
      ["issue", "close", "4598", "--repo", REPO, "--reason", "completed"],
      { cwd: ROOT },
    );
    expect(outcome).toEqual({ closed: [TICKET], leftOpen: [], unclosed: [] });
  });

  it("does not close a ticket that is already closed", async () => {
    const { context, run } = contextOf("42", {}, false, { fs: FS });
    run.mockResolvedValue(viewReturns("CLOSED"));

    await closeTickets(context, ROOT, planOf([{ number: 4598 }]));
    expect(run.mock.calls.map((call) => call[1][1])).toEqual(["view"]);
  });

  it("closes a ticket in another repository in that repository", async () => {
    const { context, run } = contextOf("42", {}, false, { fs: FS });
    run.mockResolvedValue(viewReturns("OPEN", "Other"));
    const plan = planOf([{ repo: "corekraft/undercurrent", number: 7 }]);

    await closeTickets(context, ROOT, plan);
    expect(run).toHaveBeenCalledWith(
      "gh",
      [
        "issue",
        "close",
        "7",
        "--repo",
        "corekraft/undercurrent",
        "--reason",
        "completed",
      ],
      { cwd: ROOT },
    );
  });
});

describe("closeTickets leaves an idea ticket open and names its outcome command", () => {
  it("runs no gh call for the idea's own ticket", async () => {
    const { context, run } = contextOf("42", {}, false, { fs: FS });
    const idea = { name: "0079", ticket: { repo: REPO, number: 4598 } };

    await closeTickets(context, ROOT, planOf([{ number: 4598 }], idea));
    expect(run).not.toHaveBeenCalled();
  });

  it("names the idea ticket it leaves open, with the outcome command that closes it", async () => {
    const { context } = contextOf("42", {}, false, { fs: FS });
    const idea = { name: "0079", ticket: { repo: REPO, number: 4598 } };

    const outcome = await closeTickets(
      context,
      ROOT,
      planOf([{ number: 4598 }], idea),
    );
    expect(outcome).toEqual({
      closed: [],
      leftOpen: [
        { url: TICKET, command: "harness outcome record --idea 0079" },
      ],
      unclosed: [],
    });
  });
});

describe("closeTickets names the outcome command for the idea's own ticket", () => {
  it("names the number of the idea record whose issue is the ticket", async () => {
    const { context } = contextOf("42", {}, false, { fs: FS });
    ideaList.mockResolvedValue([
      { number: "0193", issue: "https://github.com/corekraft/kore/issues/193" },
      { number: "0079", issue: "4598" },
    ]);
    const idea = { name: "#4598", ticket: { repo: REPO, number: 4598 } };

    const outcome = await closeTickets(
      context,
      ROOT,
      planOf([{ number: 4598 }], idea),
    );
    expect(outcome.leftOpen).toEqual([
      { url: TICKET, command: "harness outcome record --idea 0079" },
    ]);
  });

  it("names the idea list when no idea record holds the ticket", async () => {
    const { context } = contextOf("42", {}, false, { fs: FS });
    ideaList.mockResolvedValue([
      { number: "0193", issue: "https://github.com/corekraft/kore/issues/193" },
    ]);
    const idea = { name: "#4598", ticket: { repo: REPO, number: 4598 } };

    const outcome = await closeTickets(
      context,
      ROOT,
      planOf([{ number: 4598 }], idea),
    );
    expect(outcome.leftOpen).toEqual([
      { url: TICKET, command: "harness idea list" },
    ]);
  });

  it("names the idea list and still closes the other tickets when an idea record cannot be read", async () => {
    const { context, run } = contextOf("42", {}, false, { fs: FS });
    ideaList.mockRejectedValue(
      new IdeaError("the idea record 0079 has no front matter"),
    );
    run.mockImplementation(async (_cmd: string, args: string[]) =>
      args[1] === "view"
        ? viewReturns("OPEN")
        : { code: 0, stdout: "", stderr: "" },
    );
    const idea = { name: "#4598", ticket: { repo: REPO, number: 4598 } };

    const outcome = await closeTickets(
      context,
      ROOT,
      planOf([{ number: 4598 }, { number: 4599 }], idea),
    );
    expect(outcome.leftOpen).toEqual([
      { url: TICKET, command: "harness idea list" },
    ]);
    expect(outcome.closed).toEqual([
      "https://github.com/corekraft/kore/issues/4599",
    ]);
  });

  it("leaves the idea's ticket open when a reference names its repository in another case", async () => {
    const { context, run } = contextOf("42", {}, false, { fs: FS });
    const idea = { name: "0079", ticket: { repo: REPO, number: 4598 } };
    const plan = planOf([{ repo: "CorekRaft/Kore", number: 4598 }], idea);

    const outcome = await closeTickets(context, ROOT, plan);
    expect(run).not.toHaveBeenCalled();
    expect(outcome.leftOpen).toEqual([
      {
        url: "https://github.com/CorekRaft/Kore/issues/4598",
        command: "harness outcome record --idea 0079",
      },
    ]);
  });
});

describe("closeTickets names the ticket and the command when a close fails", () => {
  it("names the ticket, the reason and the command when gh refuses the close", async () => {
    const { context, run } = contextOf("42", {}, false, { fs: FS });
    run.mockImplementation(async (_cmd: string, args: string[]) =>
      args[1] === "view"
        ? viewReturns("OPEN")
        : {
            code: 1,
            stdout: "",
            stderr: "Resource not accessible by integration\n",
          },
    );

    const outcome = await closeTickets(
      context,
      ROOT,
      planOf([{ number: 4598 }]),
    );
    expect(outcome.closed).toEqual([]);
    expect(outcome.unclosed).toEqual([
      {
        url: TICKET,
        title: "A merge leaves it open",
        reason: "gh could not close it: Resource not accessible by integration",
        command: CLOSE_4598,
      },
    ]);
  });

  it("names the ticket and the close command when gh cannot read the ticket", async () => {
    const { context, run } = contextOf("42", {}, false, { fs: FS });
    run.mockResolvedValue({ code: 1, stdout: "", stderr: "not found\n" });

    const outcome = await closeTickets(
      context,
      ROOT,
      planOf([{ number: 4598 }]),
    );
    expect(outcome.unclosed).toEqual([
      {
        url: TICKET,
        reason: "gh could not read it: not found",
        command: CLOSE_4598,
      },
    ]);
  });

  it("keeps closing the other tickets when one close fails", async () => {
    const { context, run } = contextOf("42", {}, false, { fs: FS });
    run.mockImplementation(async (_cmd: string, args: string[]) => {
      if (args[1] === "view") {
        return viewReturns("OPEN", "T");
      }
      return args[2] === "4598"
        ? { code: 1, stdout: "", stderr: "denied\n" }
        : { code: 0, stdout: "", stderr: "" };
    });

    const outcome = await closeTickets(
      context,
      ROOT,
      planOf([{ number: 4598 }, { number: 4599 }]),
    );
    expect(outcome.closed).toEqual([
      "https://github.com/corekraft/kore/issues/4599",
    ]);
    expect(outcome.unclosed.map((item) => item.url)).toEqual([TICKET]);
  });
});
