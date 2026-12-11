import { describe, expect, it, vi } from "vitest";
import type { CliDeps, CommandContext } from "../runtime/index.js";
import {
  createTicket,
  findTicket,
  ticketMarker,
} from "./cleanup-ticket-issue.js";
import { FlagError } from "./overlay.js";

const FLAG = "ingress-agentgateway";
const TICKET_URL = "https://github.com/corekraft/kore/issues/9001";
const OK = { code: 0, stdout: "", stderr: "" };

interface Answers {
  list?: unknown[];
  create?: { code: number; stdout: string; stderr: string };
  env?: Record<string, string>;
}

function fakeContext(answers: Answers = {}) {
  const run = vi.fn(
    (_command: string, args: readonly string[], _options?: unknown) => {
      if (args[1] === "list") {
        return Promise.resolve({
          ...OK,
          stdout: JSON.stringify(answers.list ?? []),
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
  const deps = { runner: { run }, env: answers.env ?? {} };
  const context = {
    json: false,
    options: {},
    deps: deps as unknown as CliDeps,
  } satisfies CommandContext;
  return { context, run };
}

function createInput(run: ReturnType<typeof fakeContext>["run"]): string {
  const call = run.mock.calls.find(([, args]) => args[1] === "create");
  return (call?.[2] as { input: string } | undefined)?.input ?? "";
}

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
});

describe("cleanup ticket creation", () => {
  it("opens a retirement ticket with the four labels, from a body that opens with a sender line", async () => {
    const { context, run } = fakeContext();
    expect(await createTicket(context, "/repo", FLAG)).toEqual({
      number: 9001,
      url: TICKET_URL,
    });
    const args = run.mock.calls.find(([, a]) => a[1] === "create")?.[1];
    expect(args).toEqual(
      expect.arrayContaining([
        "--title",
        `Retire flag ${FLAG}: delete its off path`,
        "--label",
        "ready-for-agent",
        "shape:dev-tooling",
        "product-evidence-activation",
        "tier:9",
      ]),
    );
    const body = createInput(run);
    expect(body.split("\n")[0]).toBe(
      "sender: the main session (flag activate)",
    );
    expect(body).toContain(`harness flag retire ${FLAG}`);
    expect(body).toContain(ticketMarker(FLAG));
  });

  it("names the spawned session in the sender line when the role and name are set", async () => {
    const { context, run } = fakeContext({
      env: { KORE_ROLE: "advisor", KORE_AGENT: "cleanup-advisor" },
    });
    await createTicket(context, "/repo", FLAG);
    expect(createInput(run).split("\n")[0]).toBe(
      "sender: advisor cleanup-advisor (flag activate)",
    );
  });

  it("refuses a sender line that cannot name its session, before any issue is opened", async () => {
    const { context, run } = fakeContext({ env: { KORE_ROLE: "advisor" } });
    await expect(createTicket(context, "/repo", FLAG)).rejects.toThrow(
      /KORE_AGENT/,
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
});
