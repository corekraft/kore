import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DecisionError,
  decisionTwoWayCheckOn,
  postVerdict,
  recordVerdictRoute,
  type VerdictPorts,
} from "../decision/index.js";
import { numberedIssue } from "../idea/index.js";
import { contextWith, fakeLedger } from "./command-support.js";
import { postCommands } from "./decision-post-commands.js";
import { routePorts } from "./decision-post-route.js";
import { openLedger } from "./ledger-commands.js";

// `decision post verdict` is the unit with postVerdict and the route's ports mocked: each test asserts what the
// command hands postVerdict (its ports, the stdin text and the flags), what its own verdict ports do with gh and the
// ledger, and the exit codes. The brief operand is in decision-post-commands.spec.ts.

vi.mock("../decision/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../decision/index.js")>()),
  postVerdict: vi.fn(),
  recordVerdictRoute: vi.fn(),
  decisionTwoWayCheckOn: vi.fn(),
}));
vi.mock("../idea/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../idea/index.js")>()),
  numberedIssue: vi.fn(),
}));
vi.mock("./decision-post-route.js", () => ({ routePorts: vi.fn() }));
vi.mock("./ledger-commands.js");

const ROOT = "/repo";
const ENV = {
  KORE_ROLE: "challenger",
  KORE_AGENT: "challenge-2252",
  KORE_MODEL: "claude-haiku-5-5",
};
const TEXT = "the verdict read from stdin";
const DIGEST = "d".repeat(64);
/** The route's ports, as the mocked routePorts builds them; the command hands them on beside the verdict's. */
const ROUTE_PORTS = {
  comments: vi.fn(),
  recorded: vi.fn(),
  recordRoute: vi.fn(),
};
const BRIEF_BODY = "the brief issue body as GitHub holds it";
const VERDICT_URL =
  "https://github.com/corekraft/kore/issues/2241#issuecomment-9";

/** A runner whose gh calls answer with the given reply. */
function runnerReplying(
  reply: { code: number; stdout: string; stderr: string } = {
    code: 0,
    stdout: `${VERDICT_URL}\n`,
    stderr: "",
  },
) {
  return vi.fn(() => Promise.resolve(reply));
}

/** A command context for the verdict operand, with the flags and stdin the test gives. */
function context({
  env = ENV,
  stdin = TEXT,
  run = runnerReplying(),
  options = { issue: "2241" },
  json = false,
  operand = "verdict",
}: {
  env?: Record<string, string | undefined>;
  stdin?: string;
  run?: ReturnType<typeof runnerReplying>;
  options?: Record<string, string | boolean>;
  json?: boolean;
  operand?: string | undefined;
} = {}) {
  const deps = {
    root: vi.fn(() => Promise.resolve(ROOT)),
    runner: { run },
    clock: {
      now: vi.fn(() => new Date("2026-11-29T10:00:00Z")),
      sleep: vi.fn(() => Promise.resolve()),
    },
    fs: {},
    stdin: vi.fn(() => Promise.resolve(stdin)),
    stdout: vi.fn<(text: string) => void>(),
    stderr: vi.fn<(text: string) => void>(),
    env,
  };
  return {
    ctx: contextWith(deps, options, json, operand),
    deps,
    run,
  };
}

/** The ports the command handed to postVerdict. */
function portsOf(): VerdictPorts {
  const call = vi.mocked(postVerdict).mock.calls[0];
  if (call === undefined) {
    throw new Error(
      "postVerdict was not called, so there are no ports to read",
    );
  }
  return call[0];
}

const post = () => postCommands["post"];

beforeEach(() => {
  vi.mocked(openLedger).mockResolvedValue({ ledger: fakeLedger().ledger });
  vi.mocked(numberedIssue).mockResolvedValue({
    number: "2241",
    repo: "corekraft/kore",
  });
  vi.mocked(postVerdict).mockResolvedValue({
    number: 2241,
    url: VERDICT_URL,
    door: "two-way",
    escalates: false,
    outsideProduct: false,
    reused: false,
    session: "challenge-2252",
    digest: DIGEST,
  });
  vi.mocked(recordVerdictRoute).mockResolvedValue(undefined);
  vi.mocked(decisionTwoWayCheckOn).mockResolvedValue(false);
  vi.mocked(routePorts).mockReturnValue(ROUTE_PORTS);
});

describe("decision post verdict: the operand and --issue", () => {
  it("refuses a verdict with no --issue, with exit 2, and no GitHub or ledger call", async () => {
    const { ctx, deps, run } = context({ options: {} });

    expect(await post()?.run(ctx)).toBe(2);
    expect(deps.stderr).toHaveBeenCalledWith(
      expect.stringContaining("decision post verdict needs --issue"),
    );
    expect(postVerdict).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  });

  it("refuses an --issue that is not an issue number, with exit 2 and nothing posted", async () => {
    const { ctx, deps } = context({ options: { issue: "abc" } });

    expect(await post()?.run(ctx)).toBe(2);
    expect(deps.stderr).toHaveBeenCalledWith(
      expect.stringContaining('--issue "abc" is not an issue number'),
    );
    expect(postVerdict).not.toHaveBeenCalled();
  });
});

describe("decision post verdict: what it hands postVerdict", () => {
  it("passes the stdin text, the issue and the outside-product flag, with the spawn environment", async () => {
    const { ctx, deps } = context({
      options: { issue: "2241", "outside-product": true },
    });

    expect(await post()?.run(ctx)).toBe(0);

    expect(deps.stdin).toHaveBeenCalled();
    expect(postVerdict).toHaveBeenCalledWith(
      {
        env: ENV,
        brief: expect.any(Function),
        comment: expect.any(Function),
        comments: ROUTE_PORTS.comments,
        recorded: ROUTE_PORTS.recorded,
        record: expect.any(Function),
        recordRoute: ROUTE_PORTS.recordRoute,
      },
      TEXT,
      { issue: 2241, outsideProduct: true, twoWayCheck: false },
    );
  });

  it("passes outsideProduct false when the flag is not given", async () => {
    const { ctx } = context();

    await post()?.run(ctx);

    expect(postVerdict).toHaveBeenCalledWith(expect.any(Object), TEXT, {
      issue: 2241,
      outsideProduct: false,
      twoWayCheck: false,
    });
  });
});

describe("decision post verdict: the brief port", () => {
  it("reads the brief's body through gh, from the repository numberedIssue names", async () => {
    const run = runnerReplying({
      code: 0,
      stdout: JSON.stringify({ body: BRIEF_BODY }),
      stderr: "",
    });
    const { ctx } = context({ run });
    await post()?.run(ctx);

    expect(await portsOf().brief(2241)).toBe(BRIEF_BODY);
    expect(numberedIssue).toHaveBeenCalledWith({ run }, ROOT, "2241");
    expect(run).toHaveBeenCalledWith(
      "gh",
      ["issue", "view", "2241", "--repo", "corekraft/kore", "--json", "body"],
      { cwd: ROOT },
    );
  });

  it("refuses, naming gh's reason, when the brief cannot be read", async () => {
    const run = runnerReplying({ code: 1, stdout: "", stderr: "HTTP 404" });
    const { ctx } = context({ run });
    await post()?.run(ctx);

    await expect(portsOf().brief(2241)).rejects.toThrow(
      /gh issue view failed[\s\S]*HTTP 404/,
    );
  });
});

describe("decision post verdict: the comment and record ports", () => {
  it("posts the verdict as a comment on the brief issue, with the body on stdin", async () => {
    const run = runnerReplying();
    const { ctx } = context({ run });
    await post()?.run(ctx);

    expect(await portsOf().comment(2241, "the verdict body")).toBe(VERDICT_URL);
    expect(run).toHaveBeenCalledWith(
      "gh",
      [
        "issue",
        "comment",
        "2241",
        "--repo",
        "corekraft/kore",
        "--body-file",
        "-",
      ],
      { cwd: ROOT, input: "the verdict body" },
    );
  });

  it("refuses, naming gh's reason, when the comment cannot be posted", async () => {
    const run = runnerReplying({
      code: 1,
      stdout: "",
      stderr: "HTTP 403: resource not accessible",
    });
    const { ctx } = context({ run });
    await post()?.run(ctx);

    await expect(portsOf().comment(2241, "body")).rejects.toThrow(
      /gh issue comment failed[\s\S]*HTTP 403/,
    );
  });

  it("records decision.verdict with the door, the flags and the challenger's writer", async () => {
    const { ledger, write } = fakeLedger();
    vi.mocked(openLedger).mockResolvedValueOnce({ ledger });
    const { ctx } = context();
    await post()?.run(ctx);

    expect(
      await portsOf().record({
        number: 2241,
        door: "two-way",
        escalates: false,
        outsideProduct: true,
        role: "challenger",
        session: "challenge-2252",
        writerModel: "claude-haiku-5-5",
        digest: DIGEST,
      }),
    ).toEqual({ ok: true });
    expect(write).toHaveBeenCalledWith(
      expect.objectContaining({
        source: "claude",
        kind: "decision.verdict",
        occurredAt: "2026-11-29T10:00:00.000Z",
        number: 2241,
        door: "two-way",
        escalates: false,
        outsideProduct: true,
        role: "challenger",
        session: "challenge-2252",
        writerModel: "claude-haiku-5-5",
      }),
    );
  });
});

describe("decision post verdict: output and refusals", () => {
  it("prints the posted verdict's issue and URL, with exit 0", async () => {
    const { ctx, deps } = context();

    expect(await post()?.run(ctx)).toBe(0);

    expect(deps.stdout).toHaveBeenCalledWith(
      `Posted verdict on brief #2241: ${VERDICT_URL}\n`,
    );
  });

  it("prints the posted verdict as one object under --json, with exit 0", async () => {
    const { ctx, deps } = context({ json: true });

    expect(await post()?.run(ctx)).toBe(0);

    expect(deps.stdout).toHaveBeenCalledWith(
      `${JSON.stringify({ number: 2241, url: VERDICT_URL })}\n`,
    );
  });

  it("prints postVerdict's refusal and exits 1, with nothing printed to stdout", async () => {
    vi.mocked(postVerdict).mockRejectedValueOnce(
      new DecisionError("This session wrote the brief (session decide-2241)."),
    );
    const { ctx, deps } = context();

    expect(await post()?.run(ctx)).toBe(1);

    expect(deps.stderr).toHaveBeenCalledWith(
      "This session wrote the brief (session decide-2241).\n",
    );
    expect(deps.stdout).not.toHaveBeenCalled();
  });

  it("refuses with the ledger's error and exit 1 before postVerdict, so a missing ledger posts nothing", async () => {
    vi.mocked(openLedger).mockResolvedValueOnce({
      error: "no ledger under this checkout.",
    });
    const { ctx, deps, run } = context();

    expect(await post()?.run(ctx)).toBe(1);

    expect(deps.stderr).toHaveBeenCalledWith(
      "no ledger under this checkout.\n",
    );
    expect(postVerdict).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  });
});
