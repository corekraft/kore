import { beforeEach, describe, expect, it, vi } from "vitest";
import { formatSender, type Sender } from "../sender/index.js";
import { DecisionError } from "./decision.js";
import {
  closeSuperseded,
  parentOf,
  refuseDuplicate,
  type DedupePorts,
} from "./post-dedupe.js";

vi.mock("../sender/index.js", () => ({ formatSender: vi.fn() }));

const SENDER: Sender = {
  command: "decision post brief",
  session: { role: "researcher", name: "decide-3273" },
};
const unblocking = (text: string) =>
  `### Question\n\nq\n\n### Unblocks\n\n${text}\n\n### Recommended default and its date, or none\n\n#7`;
const open = (number: number, parent: string) => ({
  number,
  url: `https://github.com/corekraft/kore/issues/${number}`,
  title: `Decision ${number}`,
  body: unblocking(`#${parent}`),
});

function portsFor(issues = [open(3253, "2535"), open(3200, "99")]) {
  const openBriefs = vi.fn<DedupePorts["openBriefs"]>(() =>
    Promise.resolve({ issues }),
  );
  const closeBrief = vi.fn<DedupePorts["closeBrief"]>(() =>
    Promise.resolve({ ok: true as const }),
  );
  const dependentsOf = vi.fn<DedupePorts["dependentsOf"]>(() =>
    Promise.resolve({ dependents: [] }),
  );
  const addBlocker = vi.fn<DedupePorts["addBlocker"]>(() =>
    Promise.resolve({ ok: true as const }),
  );
  return { openBriefs, closeBrief, dependentsOf, addBlocker };
}

const ticket = (number: number) =>
  `https://github.com/corekraft/kore/issues/${number}`;

function graph(links: Record<number, number[]>) {
  const closed = new Set<number>();
  const blocks = new Map(
    Object.entries(links).map(([blocker, held]) => [
      Number(blocker),
      new Set(held.map(ticket)),
    ]),
  );
  const ports = portsFor();
  ports.dependentsOf.mockImplementation((issue) =>
    Promise.resolve({ dependents: [...(blocks.get(issue) ?? [])] }),
  );
  ports.addBlocker.mockImplementation((dependent, blocker) => {
    blocks.set(blocker, (blocks.get(blocker) ?? new Set()).add(dependent));
    return Promise.resolve({ ok: true as const });
  });
  ports.closeBrief.mockImplementation((issue) => {
    closed.add(issue);
    return Promise.resolve({ ok: true as const });
  });
  const openBlockersOf = (dependent: number) =>
    [...blocks]
      .filter(
        ([blocker, held]) =>
          !closed.has(blocker) && held.has(ticket(dependent)),
      )
      .map(([blocker]) => blocker);
  return { ports, closed, openBlockersOf };
}

beforeEach(() => {
  vi.mocked(formatSender).mockReturnValue("sender: researcher decide-3273");
});

describe("parentOf: a brief's parent is the first ticket it unblocks", () => {
  it("reads the first issue named in the Unblocks section", () => {
    expect(parentOf(unblocking("#2535 (its writer), #1663 (the sink)"))).toBe(
      2535,
    );
  });

  it.each(["none", "nothing yet"])("has none for %s", (text) => {
    expect(parentOf(unblocking(text))).toBeUndefined();
  });

  it("has none for an issue with no Unblocks section", () => {
    expect(parentOf("Blocked by #12")).toBeUndefined();
  });
});

describe("refuseDuplicate", () => {
  it("refuses a second brief for the same parent, naming the open brief and --supersedes", async () => {
    const error = await refuseDuplicate(portsFor(), 2535, undefined).catch(
      (thrown: unknown) => thrown,
    );

    expect(error).toBeInstanceOf(DecisionError);
    expect((error as Error).message).toContain("#3253");
    expect((error as Error).message).toContain("--supersedes 3253");
    expect((error as Error).message).toContain("#2535");
    expect((error as Error).message).not.toContain("#3200");
  });

  it("allows it when --supersedes names the open brief", async () => {
    await expect(
      refuseDuplicate(portsFor(), 2535, 3253),
    ).resolves.toBeUndefined();
  });

  it("refuses when --supersedes names another issue than the open brief", async () => {
    await expect(refuseDuplicate(portsFor(), 2535, 3200)).rejects.toThrow(
      "#3253",
    );
  });

  it("refuses while a further open brief for the parent is not the one named", async () => {
    const ports = portsFor([open(3253, "2535"), open(3255, "2535")]);

    await expect(refuseDuplicate(ports, 2535, 3253)).rejects.toThrow("#3255");
  });

  it("says how to reduce several open briefs to one", async () => {
    const ports = portsFor([open(3253, "2535"), open(3255, "2535")]);

    await expect(refuseDuplicate(ports, 2535, undefined)).rejects.toThrow(
      "rerun the brief already filed as #3255 with --supersedes 3253",
    );
  });

  it.each([[[open(3253, "2535")]], [[open(3253, "2535"), open(3255, "2535")]]])(
    "says not to supersede an open brief that asks a different question",
    async (issues) => {
      await expect(
        refuseDuplicate(portsFor(issues), 2535, undefined),
      ).rejects.toThrow(
        "If an open brief asks a different question, do not supersede it: wait until it is answered or closed, then rerun this command.",
      );
    },
  );

  it("reads nothing for a brief that unblocks no ticket", async () => {
    const ports = portsFor();

    await refuseDuplicate(ports, undefined, undefined);

    expect(ports.openBriefs).not.toHaveBeenCalled();
  });

  it("refuses, filing nothing, when the open briefs cannot be read", async () => {
    const ports = portsFor();
    ports.openBriefs.mockResolvedValueOnce({ error: "gh issue list failed" });

    await expect(refuseDuplicate(ports, 2535, undefined)).rejects.toThrow(
      "gh issue list failed",
    );
  });
});

describe("closeSuperseded", () => {
  const FILED = {
    number: 3255,
    url: "https://github.com/corekraft/kore/issues/3255",
  };

  it("closes the earlier brief with a sender-lined link to the new one", async () => {
    const ports = portsFor();

    await closeSuperseded(ports, SENDER, FILED, 3253);

    expect(ports.closeBrief).toHaveBeenCalledWith(
      3253,
      `sender: researcher decide-3273\nSuperseded by #3255: ${FILED.url}`,
    );
  });

  it("says how to finish when the close fails", async () => {
    const ports = portsFor();
    ports.closeBrief.mockResolvedValueOnce({ ok: false, message: "gh down" });

    await expect(closeSuperseded(ports, SENDER, FILED, 3253)).rejects.toThrow(
      /gh down.*--supersedes 3253/,
    );
  });

  it("moves every dependent to the new brief before the earlier one closes", async () => {
    const { ports, closed, openBlockersOf } = graph({ 3253: [2535, 2600] });

    await closeSuperseded(ports, SENDER, FILED, 3253);

    expect(closed).toContain(3253);
    expect(openBlockersOf(2535)).toEqual([3255]);
    expect(openBlockersOf(2600)).toEqual([3255]);
  });

  it("keeps the earlier brief open when a dependent cannot be moved, and a rerun finishes", async () => {
    const { ports, closed, openBlockersOf } = graph({ 3253: [2535, 2600] });
    const add = ports.addBlocker.getMockImplementation()!;
    ports.addBlocker.mockImplementationOnce(add);
    ports.addBlocker.mockResolvedValueOnce({ ok: false, message: "gh down" });

    await expect(closeSuperseded(ports, SENDER, FILED, 3253)).rejects.toThrow(
      /gh down.*--supersedes 3253/,
    );
    expect(closed).not.toContain(3253);
    expect(openBlockersOf(2600)).toEqual([3253]);

    await closeSuperseded(ports, SENDER, FILED, 3253);

    expect(openBlockersOf(2535)).toEqual([3255]);
    expect(openBlockersOf(2600)).toEqual([3255]);
    expect(ports.addBlocker).toHaveBeenCalledTimes(3);
  });

  it.each([3253, 3255])(
    "keeps the earlier brief open when the dependents of #%i cannot be read",
    async (unread) => {
      const { ports, closed } = graph({ 3253: [2535] });
      const read = ports.dependentsOf.getMockImplementation()!;
      ports.dependentsOf.mockImplementation((issue) =>
        issue === unread ? Promise.resolve({ error: "gh down" }) : read(issue),
      );

      await expect(closeSuperseded(ports, SENDER, FILED, 3253)).rejects.toThrow(
        "gh down",
      );
      expect(closed.size).toBe(0);
    },
  );

  it("never makes the new brief block itself", async () => {
    const { ports } = graph({ 3253: [3255] });

    await closeSuperseded(ports, SENDER, FILED, 3253);

    expect(ports.addBlocker).not.toHaveBeenCalled();
  });
});
