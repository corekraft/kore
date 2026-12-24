import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { fakeContext } from "./command-support.js";
import { runNotices } from "./flag-app-notices.js";
import { markerTrustFor } from "./poll-helpers.js";

vi.mock("./poll-helpers.js", () => ({
  markerTrustFor: vi.fn(async () => ({ value: undefined })),
}));

type Stored = { url: string; body: string };
type Notice = {
  flag: string;
  stage: number;
  record_id: number;
  opened_at: string;
};
type Options = Record<string, string>;
type Env = Record<string, string | undefined>;

const SERVICE = "https://flags.example.test";
const TOKEN = ["notice", "mirror", "token"].join("-");
const ENV = { KORE_FLAG_SERVICE_URL: SERVICE, KORE_FLAG_SERVICE_TOKEN: TOKEN };
const ISSUE = "https://github.com/corekraft/kore/issues/7";
const OPTIONS: Options = { app: "checkout", "rollout-ticket": "7" };
const USAGE =
  "Usage: harness flag app notices, with the app name and the rollout ticket number.";
const NOT_MIRRORED =
  "so nothing is mirrored. Check the return-notices answer of the flag service, then run the command again.";
const FIRST: Notice = { flag: "cart", stage: 2, record_id: 12, opened_at: "" };
const SECOND: Notice = {
  flag: "search",
  stage: 3,
  record_id: 21,
  opened_at: "",
};
const MISSING_APP = `Missing --app. ${USAGE}\n`;
const MISSING_TICKET = `Missing --rollout-ticket. ${USAGE}\n`;
const TICKET = `--rollout-ticket must be a whole number above 0, such as 7. ${USAGE}\n`;
const UNSET =
  "KORE_FLAG_SERVICE_URL is not set. Set it to the flag service's address, such as https://flags.example.test, then run the command again.\n";
const BAD_STAGE = `The flag service answered a return notice whose "stage" is not as expected, ${NOT_MIRRORED}\n`;
const NO_LIST = `The flag service answered without a notices list, ${NOT_MIRRORED}\n`;

function service(status: number, body: unknown) {
  const fetch = vi.fn(async (_url: string, _init?: RequestInit) => {
    return new Response(JSON.stringify(body), { status });
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

function answer(...notices: unknown[]) {
  return service(200, { app: "checkout", notices });
}

function ok(stdout: string) {
  return { code: 0, stdout, stderr: "" };
}

function ghStub(stored: Stored[], failComment?: string) {
  return vi.fn<Runner["run"]>(async (_command, args, options) => {
    if (args[1] === "view") {
      return ok(JSON.stringify({ comments: stored }));
    }
    const body = options?.input ?? "";
    if (failComment !== undefined && body.includes(failComment)) {
      return { code: 1, stdout: "", stderr: "HTTP 502: Bad Gateway" };
    }
    const url = `${ISSUE}#issuecomment-${stored.length + 1}`;
    stored.push({ url, body });
    return ok(`${url}\n`);
  });
}

function drive(
  options: Options = OPTIONS,
  env: Env = ENV,
  stored: Stored[] = [],
  failComment?: string,
) {
  const gh = ghStub(stored, failComment);
  const found = fakeContext({ options });
  found.deps.env = env;
  found.deps.runner = { run: gh };
  return { gh, found, exit: () => runNotices(found.context) };
}

function lineOf(notice: Notice, mirror: string, url?: string) {
  const { flag, stage, record_id } = notice;
  const fields = { flag, stage, record_id, mirror };
  return `${JSON.stringify(url === undefined ? fields : { ...fields, url })}\n`;
}

function trustedGh(stored: Stored[], pages: unknown[]) {
  return vi.fn<Runner["run"]>(async (_command, args, options) => {
    if (args[0] === "api") {
      return ok(JSON.stringify(pages));
    }
    const url = `${ISSUE}#issuecomment-${stored.length + 1}`;
    stored.push({ url, body: options?.input ?? "" });
    return ok(`${url}\n`);
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("harness flag app notices with marker-known-authors on", () => {
  it("comments a notice whose marker only an account outside the trusted set wrote", async () => {
    vi.mocked(markerTrustFor).mockResolvedValueOnce({
      value: { owner: "owner" },
    });
    answer(FIRST);
    const { found, exit } = drive(OPTIONS, ENV, []);
    found.deps.runner = {
      run: trustedGh(
        [],
        [
          [
            {
              body: "return-notice: cart 2 12",
              created_at: "t",
              html_url: ISSUE,
              user: { login: "stranger", type: "User" },
            },
          ],
        ],
      ),
    };
    expect(await exit()).toBe(0);
    expect(found.out()).toContain('"mirror":"commented"');
  });
});

describe("harness flag app notices mirrors each open notice", () => {
  it("prints nothing when no notice is open", async () => {
    const fetch = answer();
    const { gh, found, exit } = drive();
    expect(await exit()).toBe(0);
    expect(fetch.mock.calls[0]?.[0]).toBe(
      `${SERVICE}/api/v1/apps/checkout/return-notices`,
    );
    expect(gh).not.toHaveBeenCalled();
    expect([found.out(), found.err()]).toEqual(["", ""]);
  });

  it("comments each notice in order on the ticket", async () => {
    answer(FIRST, SECOND);
    const stored: Stored[] = [];
    const { gh, found, exit } = drive(OPTIONS, ENV, stored);
    expect(await exit()).toBe(0);
    expect(stored[0]?.body).toContain("return-notice: cart 2 12");
    expect(stored[1]?.body).toContain("return-notice: search 3 21");
    expect(gh.mock.calls.every(([, args]) => args[2] === "7")).toBe(true);
    expect(found.out()).toBe(
      lineOf(FIRST, "commented", `${ISSUE}#issuecomment-1`) +
        lineOf(SECOND, "commented", `${ISSUE}#issuecomment-2`),
    );
  });

  it("writes no second comment on a repeat run", async () => {
    answer(FIRST, SECOND);
    const stored: Stored[] = [];
    await drive(OPTIONS, ENV, stored).exit();
    const again = drive(OPTIONS, ENV, stored);
    expect(await again.exit()).toBe(0);
    expect(stored).toHaveLength(2);
    expect(again.gh.mock.calls.some(([, args]) => args[1] === "comment")).toBe(
      false,
    );
    expect(again.found.out()).toBe(
      lineOf(FIRST, "present") + lineOf(SECOND, "present"),
    );
  });
});

describe("harness flag app notices stops at a failure and exits 1", () => {
  it("stops at the first gh failure and names the notice", async () => {
    answer(FIRST, SECOND);
    const { gh, found, exit } = drive(
      OPTIONS,
      ENV,
      [],
      "return-notice: cart 2 12",
    );
    expect(await exit()).toBe(1);
    expect(gh).toHaveBeenCalledTimes(2);
    expect(found.out()).toBe("");
    expect(found.err()).toBe(
      "gh failed for notice cart 2 12: gh issue comment failed for ticket #7: HTTP 502: Bad Gateway. Check gh auth status, then run the command again.\n",
    );
  });

  it("names the notice when the gh runner rejects", async () => {
    answer(FIRST, SECOND);
    const { gh, found, exit } = drive();
    gh.mockRejectedValue(new Error("spawn gh ENOENT"));
    expect(await exit()).toBe(1);
    expect(gh).toHaveBeenCalledTimes(1);
    expect(found.out() + found.err()).toBe(
      "gh failed for notice cart 2 12: spawn gh ENOENT\n",
    );
  });

  it("rethrows an error that did not come from gh", async () => {
    answer(FIRST);
    const { found, exit } = drive();
    const broken = new Error("stdout closed");
    found.deps.stdout = () => {
      throw broken;
    };
    await expect(exit()).rejects.toBe(broken);
    expect(found.err()).toBe("");
  });

  it("keeps the earlier line when a later notice fails", async () => {
    answer(FIRST, SECOND);
    const { found, exit } = drive(
      OPTIONS,
      ENV,
      [],
      "return-notice: search 3 21",
    );
    expect(await exit()).toBe(1);
    expect(found.out()).toBe(
      lineOf(FIRST, "commented", `${ISSUE}#issuecomment-1`),
    );
    expect(found.err()).toMatch(/^gh failed for notice search 3 21: /);
  });

  it("prints the service refusal and makes no gh call", async () => {
    service(503, {
      code: "UNAVAILABLE",
      message: "The flag service is restarting.",
      retry: true,
      detail: {},
    });
    const { gh, found, exit } = drive();
    expect(await exit()).toBe(1);
    expect(gh).not.toHaveBeenCalled();
    expect(found.err()).toBe(
      "UNAVAILABLE: The flag service is restarting.\nNext: wait, then run the same command again.\n",
    );
  });
});

describe("harness flag app notices refuses a bad answer or option", () => {
  it.each([
    [
      "a stage that is not a whole number",
      () => answer(FIRST, { ...SECOND, stage: "3" }),
      BAD_STAGE,
    ],
    ["no notices list", () => service(200, { app: "checkout" }), NO_LIST],
  ])("refuses %s and mirrors nothing", async (_label, setup, message) => {
    setup();
    const { gh, found, exit } = drive();
    expect(await exit()).toBe(1);
    expect(gh).not.toHaveBeenCalled();
    expect(found.err()).toBe(message);
  });

  it.each([
    ["a missing --app", { "rollout-ticket": "7" }, ENV, MISSING_APP],
    ["a missing --rollout-ticket", { app: "checkout" }, ENV, MISSING_TICKET],
    [
      "a rollout ticket of 0",
      { ...OPTIONS, "rollout-ticket": "0" },
      ENV,
      TICKET,
    ],
    [
      "a rollout ticket of x",
      { ...OPTIONS, "rollout-ticket": "x" },
      ENV,
      TICKET,
    ],
    [
      "an unset service URL",
      OPTIONS,
      { KORE_FLAG_SERVICE_TOKEN: TOKEN },
      UNSET,
    ],
  ] as [string, Options, Env, string][])(
    "refuses %s and makes no call",
    async (_label, options, env, message) => {
      const fetch = answer(FIRST);
      const { gh, found, exit } = drive(options, env);
      expect(await exit()).toBe(1);
      expect(fetch).not.toHaveBeenCalled();
      expect(gh).not.toHaveBeenCalled();
      expect(found.err()).toBe(message);
    },
  );

  it("reads with GET only and calls no return", async () => {
    const fetch = answer(FIRST);
    expect(await drive().exit()).toBe(0);
    for (const [, init] of fetch.mock.calls) {
      expect(init?.method).toBe("GET");
    }
    const source = readFileSync(
      join(import.meta.dirname, "flag-app-notices.ts"),
      "utf8",
    );
    expect(source).not.toMatch(
      /\.return\(|returnOnNotice|openStageClockTicket/,
    );
  });
});
