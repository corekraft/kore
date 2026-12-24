import { afterEach, describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { fakeContext, NOW } from "./command-support.js";
import { runFollow } from "./flag-app-follow.js";
import { recordStageEvent } from "./flag-app-stage-event.js";
import { markerTrustFor } from "./poll-helpers.js";

vi.mock("./flag-app-stage-event.js", () => ({
  recordStageEvent: vi.fn(async () => 0),
}));
vi.mock("./poll-helpers.js", () => ({
  markerTrustFor: vi.fn(async () => ({ value: undefined })),
}));

type Answers = Record<string, [number, unknown]>;

const SERVICE = "https://flags.example.test";
const TOKEN = ["follow", "run", "token"].join("-");
const ENV = { KORE_FLAG_SERVICE_URL: SERVICE, KORE_FLAG_SERVICE_TOKEN: TOKEN };
const OPTIONS = {
  app: "checkout",
  "rollout-ticket": "7",
  "series-file": "series.json",
};
const OPENED_AT = new Date(Date.parse(NOW) - 60 * 1000).toISOString();
const THREE_DAYS = new Date(
  Date.parse(NOW) - 3 * 24 * 60 * 60 * 1000,
).toISOString();
const ISSUE = "https://github.com/corekraft/kore/issues/7";
const BAD_GATEWAY = "HTTP 502: Bad Gateway";
const CART = noticeOf("cart", 2, 12);
const SEARCH = noticeOf("search", 3, 21);
const NOTICES = "GET /apps/checkout/return-notices";
const CART_RETURN = "POST /apps/checkout/flags/cart/return";
const SEARCH_RETURN = "POST /apps/checkout/flags/search/return";
const REFUSED = {
  code: "STALE_REVISION",
  message: "The revision moved.",
  retry: false,
};

function noticeOf(flag: string, stage: number, record_id: number) {
  return { flag, stage, record_id, opened_at: OPENED_AT };
}

function flagBody(stage: number, clock: string | null = null) {
  return { stage, revision: 41, clock_starts_at: clock };
}

function service(answers: Answers) {
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    const path = url.replace(`${SERVICE}/api/v1`, "");
    const [status, body] = answers[`${init?.method} ${path}`] ?? [
      404,
      { code: "NOT_STUBBED", message: `No answer for ${path}.`, retry: false },
    ];
    return new Response(JSON.stringify(body), { status });
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

function ghStub(failVerb?: string) {
  const stdout: Record<string, string> = {
    "issue view": JSON.stringify({ comments: [] }),
    "issue list": "[]",
    "issue comment": `${ISSUE}#issuecomment-1\n`,
  };
  return vi.fn<Runner["run"]>(async (_command, args) => {
    const verb = args.slice(0, 2).join(" ");
    return verb === failVerb
      ? { code: 1, stdout: "", stderr: BAD_GATEWAY }
      : { code: 0, stdout: stdout[verb] ?? "", stderr: "" };
  });
}

function drive(series: unknown[] = [], options = OPTIONS, failVerb?: string) {
  const gh = ghStub(failVerb);
  const found = fakeContext({ options });
  found.deps.env = ENV;
  found.deps.runner = { run: gh };
  Object.assign(found.deps.fs, {
    readFile: async () => JSON.stringify(series),
  });
  return { gh, found, exit: () => runFollow(found.context) };
}

function lineOf(fields: Record<string, unknown>) {
  return `${JSON.stringify(fields)}\n`;
}

function returnedOf(flag: string, stage: number) {
  return lineOf({
    action: "return",
    flag,
    stage,
    result: "returned",
    overdue: false,
  });
}

const SEARCH_CLOCK = lineOf({
  action: "stage-clock",
  flag: "search",
  stage: 2,
  result: "none",
});

function postsOf(fetch: ReturnType<typeof service>) {
  return fetch.mock.calls.filter(([, init]) => init?.method === "POST");
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("harness flag app follow returns a flag on its open notice", () => {
  it("sends one return to the stage below with the record of the notice and counts a failed item of another stage as absent", async () => {
    const fetch = service({
      [NOTICES]: [200, { app: "checkout", notices: [CART] }],
      "GET /apps/checkout/flags/cart": [200, flagBody(2)],
      [CART_RETURN]: [200, { app: "checkout", flag: "cart", stage: 1 }],
    });
    const series = [{ flag: "cart", stage: 1, result: "failed" }];
    const { gh, found, exit } = drive(series);
    expect(await exit()).toBe(0);
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      `${SERVICE}/api/v1/apps/checkout/return-notices`,
      `${SERVICE}/api/v1/apps/checkout/flags/cart`,
      `${SERVICE}/api/v1/apps/checkout/flags/cart/return`,
    ]);
    expect(postsOf(fetch)[0]?.[1]?.body).toBe(
      '{"reason":"open return notice","base_revision":41,"to_stage":1,"stage_record_id":12}',
    );
    expect(found.out()).toBe(returnedOf("cart", 2));
    expect(gh).not.toHaveBeenCalled();
  });

  it("prints the return-failed line, goes on to the next flag and exits 1", async () => {
    service({
      [NOTICES]: [200, { app: "checkout", notices: [CART, SEARCH] }],
      "GET /apps/checkout/flags/cart": [200, flagBody(2)],
      "GET /apps/checkout/flags/search": [200, flagBody(3)],
      [CART_RETURN]: [409, REFUSED],
      [SEARCH_RETURN]: [200, { app: "checkout", flag: "search", stage: 2 }],
    });
    const { found, exit } = drive();
    expect(await exit()).toBe(1);
    expect(found.out()).toBe(
      lineOf({
        action: "return",
        flag: "cart",
        stage: 2,
        result: "return-failed",
        code: 1,
        overdue: false,
      }) + returnedOf("search", 3),
    );
  });
});

describe("harness flag app follow with marker-known-authors on", () => {
  it("posts the would return line when its marker only an account outside the trusted set wrote", async () => {
    vi.mocked(markerTrustFor).mockResolvedValueOnce({
      value: { owner: "owner" },
    });
    service({
      [NOTICES]: [200, { app: "checkout", notices: [CART] }],
      "GET /apps/checkout/flags/cart": [200, flagBody(2)],
      [CART_RETURN]: [200, { app: "checkout", flag: "cart", stage: 1 }],
    });
    const { gh, exit } = drive([{ flag: "cart", stage: 2, result: "failed" }]);
    gh.mockImplementation(async (_command, args) =>
      args[0] === "api"
        ? {
            code: 0,
            stdout: JSON.stringify([
              [
                {
                  body: "would-return: checkout cart 2",
                  created_at: "t",
                  html_url: ISSUE,
                  user: { login: "stranger", type: "User" },
                },
              ],
            ]),
            stderr: "",
          }
        : { code: 0, stdout: `${ISSUE}#issuecomment-1\n`, stderr: "" },
    );
    expect(await exit()).toBe(0);
    expect(
      gh.mock.calls.filter(([, args]) => args[1] === "comment"),
    ).toHaveLength(1);
  });
});

describe("harness flag app follow reads the flags of the series", () => {
  it("prints nothing and calls only the notices when there is no notice and no series", async () => {
    const fetch = service({
      [NOTICES]: [200, { app: "checkout", notices: [] }],
    });
    const { gh, found, exit } = drive();
    expect(await exit()).toBe(0);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(gh).not.toHaveBeenCalled();
    expect([found.out(), found.err()]).toEqual(["", ""]);
  });

  it("reads a flag that only the series names once and checks its stage clock once", async () => {
    const fetch = service({
      [NOTICES]: [200, { app: "checkout", notices: [] }],
      "GET /apps/checkout/flags/search": [200, flagBody(2, THREE_DAYS)],
    });
    const series = [{ flag: "search", stage: 2, result: "passed" }];
    const { gh, found, exit } = drive(series);
    expect(await exit()).toBe(0);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(gh).toHaveBeenCalledTimes(1);
    expect(gh.mock.calls[0]?.[1].slice(0, 2)).toEqual(["issue", "list"]);
    expect(found.out()).toBe(SEARCH_CLOCK);
  });
});

describe("harness flag app follow stops at a gh failure", () => {
  it("prints the message once on stderr, keeps the earlier line, prints no line for the failing flag and makes no further gh call", async () => {
    const fetch = service({
      [NOTICES]: [200, { app: "checkout", notices: [CART] }],
      "GET /apps/checkout/flags/search": [200, flagBody(2, THREE_DAYS)],
      "GET /apps/checkout/flags/cart": [200, flagBody(2)],
      "GET /apps/checkout/flags/tail": [200, flagBody(2)],
      [CART_RETURN]: [200, { app: "checkout", flag: "cart", stage: 1 }],
    });
    const series = [
      { flag: "search", stage: 2, result: "passed" },
      { flag: "cart", stage: 2, result: "failed" },
      { flag: "tail", stage: 2, result: "failed" },
    ];
    const { gh, found, exit } = drive(series, OPTIONS, "issue view");
    expect(await exit()).toBe(1);
    expect(found.err()).toBe(
      `gh failed for flag cart: gh issue view failed for ticket #7: ${BAD_GATEWAY}. Check gh auth status, then run the command again.\n`,
    );
    expect(found.out()).toBe(SEARCH_CLOCK);
    expect(postsOf(fetch)).toHaveLength(1);
    expect(gh).toHaveBeenCalledTimes(2);
  });

  it("rethrows an error that does not come from a gh adapter and prints no gh failed line", async () => {
    service({
      [NOTICES]: [200, { app: "checkout", notices: [CART] }],
      "GET /apps/checkout/flags/cart": [200, flagBody(2)],
      [CART_RETURN]: [200, { app: "checkout", flag: "cart", stage: 1 }],
    });
    const failure = new Error("disk full");
    vi.mocked(recordStageEvent).mockRejectedValueOnce(failure);
    const { found, exit } = drive();
    await expect(exit()).rejects.toBe(failure);
    expect([found.out(), found.err()]).toEqual(["", ""]);
  });
});

describe("harness flag app follow makes no write after a refusal or a bad input", () => {
  it("prints the code and a next step when the notices are refused, and makes no other call", async () => {
    const fetch = service({
      [NOTICES]: [401, { ...REFUSED, code: "NO_TOKEN" }],
    });
    const { gh, found, exit } = drive();
    expect(await exit()).toBe(1);
    expect(found.err()).toBe(
      "NO_TOKEN: The revision moved.\nNext: set KORE_FLAG_SERVICE_TOKEN to a token that the flag service accepts, then run the command again.\n",
    );
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(gh).not.toHaveBeenCalled();
  });

  it("prints the code and a next step when a flag read is refused, and makes no write call", async () => {
    const fetch = service({
      [NOTICES]: [200, { app: "checkout", notices: [CART, SEARCH] }],
      "GET /apps/checkout/flags/cart": [200, flagBody(2)],
      "GET /apps/checkout/flags/search": [404, { ...REFUSED, code: "NO_FLAG" }],
    });
    const { gh, found, exit } = drive();
    expect(await exit()).toBe(1);
    expect(found.err()).toBe(
      "NO_FLAG: The revision moved.\nNext: change the call to match the message, then run the command again.\n",
    );
    expect(found.out()).toBe("");
    expect(postsOf(fetch)).toHaveLength(0);
    expect(gh).not.toHaveBeenCalled();
  });

  it("exits 1 on an option problem without a call", async () => {
    const fetch = service({});
    const { gh, found, exit } = drive([], { ...OPTIONS, app: "" });
    expect(await exit()).toBe(1);
    expect(found.err()).toContain("Missing --app.");
    expect(fetch).not.toHaveBeenCalled();
    expect(gh).not.toHaveBeenCalled();
  });

  it("exits 1 on an unset service setting without a call", async () => {
    const fetch = service({});
    const { gh, found, exit } = drive();
    found.deps.env = {};
    expect(await exit()).toBe(1);
    expect(found.err()).toContain("KORE_FLAG_SERVICE_URL is not set.");
    expect(fetch).not.toHaveBeenCalled();
    expect(gh).not.toHaveBeenCalled();
  });
});
