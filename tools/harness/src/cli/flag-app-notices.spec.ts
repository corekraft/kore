import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { fakeContext } from "./command-support.js";
import { flagApp } from "./flag-app-command.js";

interface ReturnNotice {
  flag: string;
  stage: number;
  record_id: number;
  opened_at: string;
}

interface StoredComment {
  url: string;
  body: string;
}

const SERVICE = "https://flags.example.test";
const NOTICES_URL = `${SERVICE}/api/v1/apps/checkout/return-notices`;
const TOKEN = ["notice", "mirror", "token"].join("-");
const CONFIGURED = {
  KORE_FLAG_SERVICE_URL: SERVICE,
  KORE_FLAG_SERVICE_TOKEN: TOKEN,
};
const REPO = "corekraft/kore";
const TICKET = "7";
const ISSUE_URL = `https://github.com/${REPO}/issues/${TICKET}`;
const COMMENT_ONE = `${ISSUE_URL}#issuecomment-1`;
const COMMENT_TWO = `${ISSUE_URL}#issuecomment-2`;
const USAGE =
  "Run `harness flag app notices --app <app> --rollout-ticket <n>`.";
const FIRST: ReturnNotice = {
  flag: "new-cart",
  stage: 2,
  record_id: 12,
  opened_at: "2026-01-01T10:00:00Z",
};
const SECOND: ReturnNotice = {
  flag: "old-search",
  stage: 3,
  record_id: 21,
  opened_at: "2026-01-02T10:00:00Z",
};

function flagService(status: number, body: unknown) {
  const fetch = vi.fn<(input: string, init?: RequestInit) => Promise<Response>>(
    async () =>
      new Response(JSON.stringify(body), {
        status,
        headers: { "content-type": "application/json" },
      }),
  );
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

function answer(...notices: unknown[]) {
  return flagService(200, { app: "checkout", notices });
}

function ok(stdout: string): RunResult {
  return { code: 0, stdout, stderr: "" };
}

function ghStub(stored: StoredComment[], failComment?: string) {
  return vi.fn<Runner["run"]>(async (_command, args, options) => {
    if (args[1] === "view") {
      return ok(JSON.stringify({ comments: stored }));
    }
    const body = options?.input ?? "";
    if (failComment !== undefined && body.includes(failComment)) {
      return { code: 1, stdout: "", stderr: "HTTP 502: Bad Gateway" };
    }
    const url = `${ISSUE_URL}#issuecomment-${stored.length + 1}`;
    stored.push({ url, body });
    return ok(`${url}\n`);
  });
}

function failingGh(stderr: string) {
  return vi.fn<Runner["run"]>(async () => ({ code: 1, stdout: "", stderr }));
}

function noticesRun(
  run: Runner["run"],
  options: Record<string, string> = {
    app: "checkout",
    "rollout-ticket": TICKET,
  },
  env: Record<string, string | undefined> = CONFIGURED,
) {
  const found = fakeContext({ operand: "notices", options });
  found.deps.env = env;
  found.deps.runner = { run };
  return found;
}

function lineOf(
  notice: ReturnNotice,
  mirror: "commented" | "present",
  url?: string,
): string {
  const fields = {
    flag: notice.flag,
    stage: notice.stage,
    record_id: notice.record_id,
    mirror,
    ...(url === undefined ? {} : { url }),
  };
  return `${JSON.stringify(fields)}\n`;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("harness flag app notices prints nothing when no return notice is open", () => {
  it("prints nothing, exits 0 and makes no gh call when the app has no open notice", async () => {
    const service = answer();
    const gh = ghStub([]);
    const found = noticesRun(gh);
    expect(await flagApp.run(found.context)).toBe(0);
    expect(service).toHaveBeenCalledTimes(1);
    expect(service).toHaveBeenCalledWith(
      NOTICES_URL,
      expect.objectContaining({
        method: "GET",
        headers: expect.objectContaining({ authorization: `Bearer ${TOKEN}` }),
      }),
    );
    expect(gh).not.toHaveBeenCalled();
    expect(found.out()).toBe("");
    expect(found.err()).toBe("");
  });
});

describe("harness flag app notices mirrors each open return notice to the rollout ticket", () => {
  it("writes one comment for each notice in the answer's order, all on the rollout ticket, and prints one JSON line each", async () => {
    answer(FIRST, SECOND);
    const stored: StoredComment[] = [];
    const gh = ghStub(stored);
    const found = noticesRun(gh);
    expect(await flagApp.run(found.context)).toBe(0);
    expect(stored).toHaveLength(2);
    expect(stored[0]?.body).toContain("return-notice: new-cart 2 12");
    expect(stored[1]?.body).toContain("return-notice: old-search 3 21");
    for (const [, args] of gh.mock.calls) {
      expect(args[2]).toBe(TICKET);
    }
    expect(found.out()).toBe(
      lineOf(FIRST, "commented", COMMENT_ONE) +
        lineOf(SECOND, "commented", COMMENT_TWO),
    );
    expect(found.err()).toBe("");
  });
});

describe("harness flag app notices writes nothing twice for a notice the ticket already has", () => {
  it("writes no second comment on a repeat run and prints mirror present for each notice", async () => {
    answer(FIRST, SECOND);
    const stored: StoredComment[] = [];
    expect(await flagApp.run(noticesRun(ghStub(stored)).context)).toBe(0);
    const again = ghStub(stored);
    const found = noticesRun(again);
    expect(await flagApp.run(found.context)).toBe(0);
    expect(stored).toHaveLength(2);
    expect(
      again.mock.calls.filter(([, args]) => args[1] === "comment"),
    ).toHaveLength(0);
    expect(found.out()).toBe(
      lineOf(FIRST, "present") + lineOf(SECOND, "present"),
    );
  });
});

describe("harness flag app notices stops at a gh failure and exits 1", () => {
  it("prints the gh cause with the notice's flag, stage and record on stderr, and makes no gh call for a later notice", async () => {
    answer(FIRST, SECOND);
    const gh = failingGh("HTTP 401: Bad credentials");
    const found = noticesRun(gh);
    expect(await flagApp.run(found.context)).toBe(1);
    expect(gh).toHaveBeenCalledTimes(1);
    expect(found.out()).toBe("");
    expect(found.err()).toBe(
      "gh failed for notice new-cart 2 12: gh issue view failed for ticket #7: HTTP 401: Bad credentials. Check gh auth status, then run the command again.\n",
    );
  });

  it("keeps the line already printed for an earlier notice when a later notice fails", async () => {
    answer(FIRST, SECOND);
    const found = noticesRun(ghStub([], "return-notice: old-search 3 21"));
    expect(await flagApp.run(found.context)).toBe(1);
    expect(found.out()).toBe(lineOf(FIRST, "commented", COMMENT_ONE));
    expect(found.err()).toBe(
      "gh failed for notice old-search 3 21: gh issue comment failed for ticket #7: HTTP 502: Bad Gateway. Check gh auth status, then run the command again.\n",
    );
  });
});

describe("harness flag app notices prints the service refusal and exits 1", () => {
  it("prints the code and a next step on stderr, exits 1 and makes no gh call", async () => {
    flagService(503, {
      code: "UNAVAILABLE",
      message: "The flag service is restarting.",
      retry: true,
      detail: {},
    });
    const gh = ghStub([]);
    const found = noticesRun(gh);
    expect(await flagApp.run(found.context)).toBe(1);
    expect(gh).not.toHaveBeenCalled();
    expect(found.out()).toBe("");
    expect(found.err()).toBe(
      "UNAVAILABLE: The flag service is restarting.\nNext: wait, then run the same command again.\n",
    );
  });
});

describe("harness flag app notices refuses an answer that is not the expected shape and mirrors nothing", () => {
  it("names the stage and makes no gh call when a notice stage is not a whole number", async () => {
    answer(FIRST, { ...SECOND, stage: "3" });
    const gh = ghStub([]);
    const found = noticesRun(gh);
    expect(await flagApp.run(found.context)).toBe(1);
    expect(gh).not.toHaveBeenCalled();
    expect(found.out()).toBe("");
    expect(found.err()).toBe(
      'The flag service answered a return notice whose "stage" is not as expected, so nothing is mirrored. Check the return-notices answer of the flag service, then run the command again.\n',
    );
  });

  it("names the notices list and makes no gh call when the answer has no notices list", async () => {
    flagService(200, { app: "checkout" });
    const gh = ghStub([]);
    const found = noticesRun(gh);
    expect(await flagApp.run(found.context)).toBe(1);
    expect(gh).not.toHaveBeenCalled();
    expect(found.err()).toBe(
      "The flag service answered without a notices list, so nothing is mirrored. Check the return-notices answer of the flag service, then run the command again.\n",
    );
  });
});

describe("harness flag app notices refuses a missing or unusable option or setting and calls nothing", () => {
  it("names the missing --app with the usage, and makes no call", async () => {
    const service = answer();
    const gh = ghStub([]);
    const found = noticesRun(gh, { "rollout-ticket": TICKET });
    expect(await flagApp.run(found.context)).toBe(1);
    expect(service).not.toHaveBeenCalled();
    expect(gh).not.toHaveBeenCalled();
    expect(found.err()).toBe(`Missing --app. ${USAGE}\n`);
  });

  it("names the missing --rollout-ticket with the usage, and makes no call", async () => {
    const service = answer(FIRST);
    const gh = ghStub([]);
    const found = noticesRun(gh, { app: "checkout" });
    expect(await flagApp.run(found.context)).toBe(1);
    expect(service).not.toHaveBeenCalled();
    expect(gh).not.toHaveBeenCalled();
    expect(found.err()).toBe(`Missing --rollout-ticket. ${USAGE}\n`);
  });

  it.each(["0", "x"])(
    "refuses a rollout ticket of %s with the usage, and makes no call",
    async (ticket) => {
      const service = answer(FIRST);
      const gh = ghStub([]);
      const found = noticesRun(gh, {
        app: "checkout",
        "rollout-ticket": ticket,
      });
      expect(await flagApp.run(found.context)).toBe(1);
      expect(service).not.toHaveBeenCalled();
      expect(gh).not.toHaveBeenCalled();
      expect(found.err()).toBe(
        `--rollout-ticket must be a whole number above 0, such as 7. ${USAGE}\n`,
      );
    },
  );

  it("names KORE_FLAG_SERVICE_URL and makes no call when the URL is not set", async () => {
    const service = answer(FIRST);
    const gh = ghStub([]);
    const found = noticesRun(gh, undefined, { KORE_FLAG_SERVICE_TOKEN: TOKEN });
    expect(await flagApp.run(found.context)).toBe(1);
    expect(service).not.toHaveBeenCalled();
    expect(gh).not.toHaveBeenCalled();
    expect(found.err()).toBe(
      "KORE_FLAG_SERVICE_URL is not set. Set it to the flag service's address, such as https://flags.example.test, then run the command again.\n",
    );
  });
});

describe("harness flag app notices reads the flag service and never returns a stage", () => {
  it("sends only GET reads to the flag service, and its source calls no return, returnOnNotice or openStageClockTicket", async () => {
    const service = answer(FIRST);
    expect(await flagApp.run(noticesRun(ghStub([])).context)).toBe(0);
    for (const [, init] of service.mock.calls) {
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
