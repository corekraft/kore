import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CliDeps, CommandContext } from "../runtime/index.js";
import {
  createTicket,
  findPredecessor,
  findTicket,
  ticketMarker,
} from "./cleanup-ticket-issue.js";
import { FlagError } from "./overlay.js";
import { formatSender, senderFrom } from "../sender/index.js";

vi.mock("../sender/index.js", () => ({
  senderFrom: vi.fn(),
  formatSender: vi.fn(),
}));

const FLAG = "ingress-agentgateway";
const TICKET_URL = "https://github.com/corekraft/kore/issues/9001";
const SENDER_LINE = "sender: MOCKED SENDER LINE (flag activate)";
const OK = { code: 0, stdout: "", stderr: "" };

interface Answers {
  list?: unknown[];
  listText?: string;
  create?: { code: number; stdout: string; stderr: string };
  env?: Record<string, string>;
}

function fakeContext(answers: Answers = {}) {
  const run = vi.fn(
    (_command: string, args: readonly string[], _options?: unknown) => {
      if (args[1] === "list") {
        return Promise.resolve({
          ...OK,
          stdout: answers.listText ?? JSON.stringify(answers.list ?? []),
        });
      }
      if (args[1] === "create") {
        return Promise.resolve(
          answers.create ?? { ...OK, stdout: `${TICKET_URL}\n` },
        );
      }
      return Promise.reject(new Error(`unexpected call ${args.join(" ")}`));
    },
  );
  const env = answers.env ?? {};
  const deps = { runner: { run }, env };
  const context = {
    json: false,
    options: {},
    deps: deps as unknown as CliDeps,
  } satisfies CommandContext;
  return { context, run, env };
}

function createInput(run: ReturnType<typeof fakeContext>["run"]): string {
  const call = run.mock.calls.find(([, args]) => args[1] === "create");
  return (call?.[2] as { input: string } | undefined)?.input ?? "";
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(senderFrom).mockReturnValue({ command: "flag activate" });
  vi.mocked(formatSender).mockReturnValue(SENDER_LINE);
});

describe("cleanup ticket search", () => {
  it("finds the issue whose body has the flag's marker on a line of its own", async () => {
    const { context } = fakeContext({
      list: [
        {
          number: 9002,
          url: "https://github.com/corekraft/kore/issues/9002",
          body: `${ticketMarker(`${FLAG}-two`)}\n`,
        },
        {
          number: 9001,
          url: TICKET_URL,
          body: `Intro\n${ticketMarker(FLAG)}\n`,
        },
      ],
    });
    expect(await findTicket(context, "/repo", FLAG)).toEqual({
      number: 9001,
      url: TICKET_URL,
    });
  });

  it("finds no ticket when no issue body carries the marker, and searches every state", async () => {
    const { context, run } = fakeContext({
      list: [{ number: 9002, url: TICKET_URL, body: "unrelated" }],
    });
    expect(await findTicket(context, "/repo", FLAG)).toBeUndefined();
    expect(run.mock.calls[0]?.[1]).toEqual(
      expect.arrayContaining([
        "--search",
        `"${ticketMarker(FLAG)}" in:body`,
        "--state",
        "all",
      ]),
    );
  });

  it("names gh auth status when the issue list is not JSON, instead of a bare parse error", async () => {
    const { context } = fakeContext({ listText: "<html>rate limited</html>" });
    await expect(findTicket(context, "/repo", FLAG)).rejects.toThrow(
      /gh issue list printed text that is not JSON.*gh auth status/,
    );
  });
});

describe("cleanup ticket creation", () => {
  it("opens a retirement ticket with the four labels, from a body that opens with the sender line", async () => {
    const { context, run, env } = fakeContext();
    expect(await createTicket(context, "/repo", FLAG)).toEqual({
      number: 9001,
      url: TICKET_URL,
    });
    expect(senderFrom).toHaveBeenCalledWith(env, "flag activate");
    const args = run.mock.calls.find(([, a]) => a[1] === "create")?.[1];
    expect(args).toEqual(
      expect.arrayContaining([
        "--title",
        `Retire flag ${FLAG}: delete its off path`,
        "--label",
        "ready-for-agent",
        "shape:dev-tooling",
        "product-evidence-activation",
        "tier:factory-3",
      ]),
    );
    const body = createInput(run);
    expect(body.split("\n")[0]).toBe(SENDER_LINE);
    expect(body).toContain(`harness flag retire ${FLAG}`);
    expect(body).toContain(ticketMarker(FLAG));
  });

  it("refuses a sender line that cannot be formed, before any issue is opened", async () => {
    vi.mocked(senderFrom).mockReturnValueOnce({ error: "MOCKED SENDER ERROR" });
    const { context, run } = fakeContext();
    await expect(createTicket(context, "/repo", FLAG)).rejects.toThrow(
      "MOCKED SENDER ERROR",
    );
    expect(run).not.toHaveBeenCalled();
  });

  it("names gh auth status when gh refuses to open the ticket", async () => {
    const { context } = fakeContext({
      create: { code: 1, stdout: "", stderr: "HTTP 403" },
    });
    await expect(createTicket(context, "/repo", FLAG)).rejects.toThrow(
      new FlagError(
        "gh issue create failed: HTTP 403. Check `gh auth status`, then rerun the same command.",
      ),
    );
  });

  it("refuses output that is not an issue URL, so a new ticket is never guessed", async () => {
    const { context } = fakeContext({
      create: { code: 0, stdout: "created\n", stderr: "" },
    });
    await expect(createTicket(context, "/repo", FLAG)).rejects.toThrow(
      "not an issue URL",
    );
  });

  it("names the predecessor under Edges as Needed to build, by its title and link", async () => {
    const { context, run } = fakeContext();
    await createTicket(context, "/repo", FLAG, PREDECESSOR);
    const body = createInput(run);
    expect(body).toContain("## Edges");
    expect(body).toContain(
      `- Needed to build: [${PREDECESSOR.title}](${PREDECESSOR.url})`,
    );
  });

  it("writes no Edges section when there is no predecessor", async () => {
    const { context, run } = fakeContext();
    await createTicket(context, "/repo", FLAG);
    expect(createInput(run)).not.toContain("Needed to build");
  });
});

const PREDECESSOR = {
  number: 9000,
  url: "https://github.com/corekraft/kore/issues/9000",
  title: "Retire flag ingress-old: delete its off path",
};

describe("cleanup ticket predecessor", () => {
  it("names the newest open activation ticket that has a marker line", async () => {
    const { context } = fakeContext({
      list: [
        {
          number: 9010,
          url: "https://github.com/corekraft/kore/issues/9010",
          title: "older",
          body: `${ticketMarker("flag-a")}\n`,
          createdAt: "2026-12-01T00:00:00Z",
        },
        {
          number: 9011,
          url: "https://github.com/corekraft/kore/issues/9011",
          title: "newest without a marker",
          body: "no marker here",
          createdAt: "2026-12-05T00:00:00Z",
        },
        {
          number: 9012,
          url: "https://github.com/corekraft/kore/issues/9012",
          title: "newest with a marker",
          body: `Intro\n${ticketMarker("flag-b")}\n`,
          createdAt: "2026-12-03T00:00:00Z",
        },
      ],
    });
    expect(await findPredecessor(context, "/repo")).toEqual({
      number: 9012,
      url: "https://github.com/corekraft/kore/issues/9012",
      title: "newest with a marker",
    });
  });

  it("finds no predecessor when no open activation ticket has a marker line", async () => {
    const { context } = fakeContext({
      list: [
        {
          number: 9011,
          url: TICKET_URL,
          title: "unrelated",
          body: "no marker",
          createdAt: "2026-12-05T00:00:00Z",
        },
      ],
    });
    expect(await findPredecessor(context, "/repo")).toBeUndefined();
  });

  it("lists only open issues with the product-evidence-activation label", async () => {
    const { context, run } = fakeContext();
    await findPredecessor(context, "/repo");
    expect(run.mock.calls[0]?.[1]).toEqual(
      expect.arrayContaining([
        "--label",
        "product-evidence-activation",
        "--state",
        "open",
      ]),
    );
  });

  it("names gh auth status when the predecessor list is not JSON", async () => {
    const { context } = fakeContext({ listText: "<html>rate limited</html>" });
    await expect(findPredecessor(context, "/repo")).rejects.toThrow(
      /gh issue list printed text that is not JSON.*gh auth status/,
    );
  });
});
