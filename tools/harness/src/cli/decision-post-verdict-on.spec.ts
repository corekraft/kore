import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DecisionError,
  decisionTwoWayCheckOn,
  postVerdict,
  recordVerdictRoute,
  type PostedVerdict,
} from "../decision/index.js";
import { contextWith, fakeLedger } from "./command-support.js";
import { postCommands } from "./decision-post-commands.js";
import { routePorts } from "./decision-post-route.js";
import { openLedger } from "./ledger-commands.js";

// `decision post verdict` with decision-two-way-check on (#2254): the route is checked once the verdict is on
// record, a rerun that posts nothing says so in text and under --json, and a refused route fails the command.
// postVerdict, recordVerdictRoute, the flag reader, the route's ports and the ledger are mocked, so each test
// asserts what the command hands them and prints (ADR 0098). The flag-off post is in decision-post-verdict-flag.spec.ts.

vi.mock("../decision/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../decision/index.js")>()),
  postVerdict: vi.fn(),
  recordVerdictRoute: vi.fn(),
  decisionTwoWayCheckOn: vi.fn(),
}));
vi.mock("./decision-post-route.js", () => ({ routePorts: vi.fn() }));
vi.mock("./ledger-commands.js");

const ROOT = "/repo";
const VERDICT_URL =
  "https://github.com/corekraft/kore/issues/2241#issuecomment-9";
const DIGEST = "d".repeat(64);
const POSTED: PostedVerdict = {
  number: 2241,
  url: VERDICT_URL,
  door: "two-way",
  escalates: false,
  outsideProduct: false,
  reused: false,
  session: "challenge-2254",
  digest: DIGEST,
};
const REUSED: PostedVerdict = { ...POSTED, reused: true };
const ROUTE_PORTS = {
  comments: vi.fn(),
  recorded: vi.fn(),
  recordRoute: vi.fn(),
};

/** The verdict command's context, with its output captured; `json` sets --json. */
function contextFor(json = false) {
  const deps = {
    root: vi.fn(() => Promise.resolve(ROOT)),
    runner: { run: vi.fn() },
    clock: {
      now: vi.fn(() => new Date("2026-11-30T10:00:00Z")),
      sleep: vi.fn(() => Promise.resolve()),
    },
    fs: {},
    stdin: vi.fn(() => Promise.resolve("the verdict read from stdin")),
    stdout: vi.fn<(text: string) => void>(),
    stderr: vi.fn<(text: string) => void>(),
    env: {},
  };
  const ctx = contextWith(deps, { issue: "2241" }, json, "verdict");
  return { ctx, deps };
}

const post = () => postCommands["post"];

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(openLedger).mockResolvedValue({ ledger: fakeLedger().ledger });
  vi.mocked(decisionTwoWayCheckOn).mockResolvedValue(true);
  vi.mocked(routePorts).mockReturnValue(ROUTE_PORTS);
  vi.mocked(postVerdict).mockResolvedValue(POSTED);
  vi.mocked(recordVerdictRoute).mockResolvedValue(undefined);
});

describe("decision post verdict with decision-two-way-check on: the route's ports", () => {
  it("builds the route's ports from the context, the checkout's root and the opened ledger", async () => {
    const { ledger } = fakeLedger();
    vi.mocked(openLedger).mockResolvedValue({ ledger });
    const { ctx } = contextFor();

    await post()?.run(ctx);

    expect(routePorts).toHaveBeenCalledWith(ctx, ROOT, ledger);
  });

  it("hands postVerdict and recordVerdictRoute the same ports, with the route's ports in them", async () => {
    const { ctx } = contextFor();

    await post()?.run(ctx);

    const handed = vi.mocked(postVerdict).mock.calls[0]?.[0];
    expect(handed).toMatchObject(ROUTE_PORTS);
    expect(recordVerdictRoute).toHaveBeenCalledWith(handed, expect.any(Object));
  });
});

describe("decision post verdict with decision-two-way-check on: the route is checked after the post", () => {
  it("checks the route once the verdict has posted, for the issue, URL, door, session and digest it posted", async () => {
    const { ctx } = contextFor();

    await post()?.run(ctx);

    expect(recordVerdictRoute).toHaveBeenCalledWith(expect.anything(), {
      issue: 2241,
      url: VERDICT_URL,
      door: "two-way",
      session: "challenge-2254",
      digest: DIGEST,
    });
    expect(
      vi.mocked(recordVerdictRoute).mock.invocationCallOrder[0],
    ).toBeGreaterThan(vi.mocked(postVerdict).mock.invocationCallOrder[0] ?? 0);
  });

  it("checks no route when the verdict is refused, so nothing is recorded for a verdict never posted", async () => {
    vi.mocked(postVerdict).mockRejectedValueOnce(
      new DecisionError("The verdict's model equals the brief's model."),
    );
    const { ctx } = contextFor();

    expect(await post()?.run(ctx)).toBe(1);
    expect(recordVerdictRoute).not.toHaveBeenCalled();
  });

  it("exits 1 and names the refusal when the route is not recorded, and prints no verdict line", async () => {
    vi.mocked(recordVerdictRoute).mockRejectedValueOnce(
      new DecisionError(
        "its route check was not recorded: the ledger is full.",
      ),
    );
    const { ctx, deps } = contextFor();

    expect(await post()?.run(ctx)).toBe(1);
    expect(deps.stderr).toHaveBeenCalledWith(
      expect.stringContaining("its route check was not recorded"),
    );
    expect(deps.stdout).not.toHaveBeenCalled();
  });
});

describe("decision post verdict with decision-two-way-check on: what it prints", () => {
  it("prints the posted line when this run posted the verdict", async () => {
    const { ctx, deps } = contextFor();

    expect(await post()?.run(ctx)).toBe(0);
    expect(deps.stdout).toHaveBeenCalledWith(
      `Posted verdict on brief #2241: ${VERDICT_URL}\n`,
    );
  });

  it("says the verdict was already posted, and that nothing was posted, when a rerun finds it on the issue", async () => {
    vi.mocked(postVerdict).mockResolvedValueOnce(REUSED);
    const { ctx, deps } = contextFor();

    expect(await post()?.run(ctx)).toBe(0);
    expect(deps.stdout).toHaveBeenCalledWith(
      `Verdict on brief #2241 was already posted: ${VERDICT_URL}. Nothing was posted; its route is recorded.\n`,
    );
  });

  it("prints reused true under --json when a rerun posted nothing", async () => {
    vi.mocked(postVerdict).mockResolvedValueOnce(REUSED);
    const { ctx, deps } = contextFor(true);

    expect(await post()?.run(ctx)).toBe(0);
    expect(deps.stdout).toHaveBeenCalledWith(
      `${JSON.stringify({ number: 2241, url: VERDICT_URL, reused: true })}\n`,
    );
  });

  it("prints reused false under --json when this run posted the verdict", async () => {
    const { ctx, deps } = contextFor(true);

    expect(await post()?.run(ctx)).toBe(0);
    expect(deps.stdout).toHaveBeenCalledWith(
      `${JSON.stringify({ number: 2241, url: VERDICT_URL, reused: false })}\n`,
    );
  });
});
