import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { fakeContext } from "./command-support.js";
import { runFollow } from "./flag-app-follow.js";
import { runNotices } from "./flag-app-notices.js";
import { markerTrustFor } from "./poll-helpers.js";

vi.mock("./poll-helpers.js", () => ({ markerTrustFor: vi.fn() }));
vi.mock("./flag-app-stage-event.js", () => ({
  recordStageEvent: vi.fn(async () => 0),
}));

const SERVICE = "https://flags.example.test";
const ENV = { KORE_FLAG_SERVICE_URL: SERVICE, KORE_FLAG_SERVICE_TOKEN: "t" };
const CART = { flag: "cart", stage: 2, record_id: 12, opened_at: "" };
const NOTICES = { app: "checkout", notices: [CART] };
const FLAG = { stage: 2, revision: 41, clock_starts_at: null };
const RETURNED = { app: "checkout", flag: "cart", stage: 1 };
const REASON =
  "gh api read the comments on #7, but the comments carry no author field";
const UNREADABLE = JSON.stringify([[{ body: "x" }]]);

function serve(answers: Record<string, unknown>) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const path = url.replace(`${SERVICE}/api/v1`, "");
      const body = answers[`${init?.method ?? "GET"} ${path}`] ?? {};
      return new Response(JSON.stringify(body), { status: 200 });
    }),
  );
}

function found(
  options: Record<string, string>,
  stdoutFor: (args: readonly string[]) => string,
) {
  const run = vi.fn<Runner["run"]>(async (_c, args) => ({
    code: 0,
    stdout: stdoutFor(args),
    stderr: "",
  }));
  const context = fakeContext({ options });
  context.deps.env = ENV;
  context.deps.runner = { run };
  return { run, context };
}

const wroteComment = (run: ReturnType<typeof found>["run"]) =>
  run.mock.calls.some(([, args]) => args[1] === "comment");

beforeEach(() => {
  vi.mocked(markerTrustFor).mockResolvedValue({ value: { owner: "owner" } });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("harness flag app notices refuses an unreadable author", () => {
  it("names the notice and the reason, and mirrors nothing for it", async () => {
    serve({ "GET /apps/checkout/return-notices": NOTICES });
    const { run, context } = found(
      { app: "checkout", "rollout-ticket": "7" },
      () => UNREADABLE,
    );

    expect(await runNotices(context.context)).toBe(1);
    expect(context.err()).toContain(
      `Return notice cart 2 12 is not mirrored: ${REASON}`,
    );
    expect(context.err()).not.toContain("gh failed");
    expect(wroteComment(run)).toBe(false);
  });
});

describe("harness flag app follow refuses an unreadable author", () => {
  it("names the flag and the reason, and posts no would-return line", async () => {
    serve({
      "GET /apps/checkout/return-notices": NOTICES,
      "GET /apps/checkout/flags/cart": FLAG,
      "POST /apps/checkout/flags/cart/return": RETURNED,
    });
    const { run, context } = found(
      { app: "checkout", "rollout-ticket": "7", "series-file": "series.json" },
      (args) => {
        if (args[0] === "api") {
          return UNREADABLE;
        }
        return args[1] === "list" ? "[]" : "";
      },
    );
    Object.assign(context.deps.fs, {
      readFile: async () =>
        JSON.stringify([{ flag: "cart", stage: 2, result: "failed" }]),
    });

    expect(await runFollow(context.context)).toBe(1);
    expect(context.err()).toContain(
      `Flag cart is not checked against the rollout ticket: ${REASON}`,
    );
    expect(context.err()).not.toContain("gh failed");
    expect(wroteComment(run)).toBe(false);
  });
});
