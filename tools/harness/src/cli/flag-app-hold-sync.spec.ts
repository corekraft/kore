import { afterEach, describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { fakeContext, NOW } from "./command-support.js";
import { flagApp } from "./flag-app-command.js";
import { ownerStopOf } from "./owner-stop-gate.js";

vi.mock("./owner-stop-gate.js", async (importOriginal) => ({
  ...(await importOriginal()),
  ownerStopOf: vi.fn(),
}));

const SERVICE = "https://flags.example.test";
const HOLD_URL = `${SERVICE}/api/v1/hold-all`;
const TOKEN = ["hold", "mirror", "token"].join("-");
const CONFIGURED = {
  KORE_FLAG_SERVICE_URL: SERVICE,
  KORE_FLAG_SERVICE_TOKEN: TOKEN,
};
const OWNER = "corekraft";
const ISSUE_URL = "https://github.com/corekraft/kore/issues/1923";
const HOLD_AT = "2026-01-01T10:00:00Z";
const HOLD_COMMENT = {
  author: { login: OWNER },
  body: "hold all",
  createdAt: HOLD_AT,
  url: `${ISSUE_URL}#issuecomment-101`,
};
const RESUME_COMMENT = {
  author: { login: OWNER },
  body: "resume",
  createdAt: "2026-01-01T11:00:00Z",
  url: `${ISSUE_URL}#issuecomment-102`,
};
const NO_HOLD_REASON =
  "No hold all comment of the owner stands on the owner-items issue at this check.";
const ANSWER = {
  scope: "all",
  standing: true,
  since: HOLD_AT,
  reason: HOLD_COMMENT.url,
  checked_at: NOW,
};

type FlagService = ReturnType<typeof stubFlagService>;

function stubFlagService(status: number, body: unknown) {
  return vi.fn<(input: string, init?: RequestInit) => Promise<Response>>(
    async () =>
      new Response(JSON.stringify(body), {
        status,
        headers: { "content-type": "application/json" },
      }),
  );
}

function commentsRunner(comments: unknown[]) {
  const run = vi.fn(async () => ({
    code: 0,
    stdout: JSON.stringify({ comments }),
    stderr: "",
  }));
  return { run, runner: { run } };
}

function failingRunner(stderr: string): Runner {
  return {
    run: vi.fn(async () => ({ code: 1, stdout: "", stderr })),
  };
}

function holdSyncRun(
  runner: Runner,
  env: Record<string, string | undefined> = CONFIGURED,
) {
  const found = fakeContext({ operand: "hold-sync", options: {} });
  found.deps.env = env;
  found.deps.runner = runner;
  return found;
}

function sentBody(service: FlagService): unknown {
  const body = service.mock.calls[0]?.[1]?.body;
  return JSON.parse(typeof body === "string" ? body : "");
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.mocked(ownerStopOf).mockReset();
});

describe("harness flag app hold-sync sends the owner's hold all state to the flag service", () => {
  it("sends one PUT with standing true, the comment time and the comment URL when the owner's hold all stands", async () => {
    const service = stubFlagService(200, ANSWER);
    vi.stubGlobal("fetch", service);
    const gh = commentsRunner([HOLD_COMMENT]);
    const found = holdSyncRun(gh.runner);
    expect(await flagApp.run(found.context)).toBe(0);
    expect(gh.run).toHaveBeenCalledWith("gh", [
      "issue",
      "view",
      "1923",
      "--repo",
      "corekraft/kore",
      "--json",
      "comments",
    ]);
    expect(service).toHaveBeenCalledTimes(1);
    expect(service).toHaveBeenCalledWith(
      HOLD_URL,
      expect.objectContaining({
        method: "PUT",
        headers: expect.objectContaining({
          authorization: `Bearer ${TOKEN}`,
        }),
      }),
    );
    expect(sentBody(service)).toStrictEqual({
      standing: true,
      since: HOLD_AT,
      reason: HOLD_COMMENT.url,
    });
    expect(JSON.parse(found.out())).toStrictEqual(ANSWER);
    expect(found.err()).toBe("");
  });

  it("sends one PUT with standing false, the check time and no checked_at when no hold all stands", async () => {
    const service = stubFlagService(200, {
      ...ANSWER,
      standing: false,
      since: NOW,
      reason: NO_HOLD_REASON,
    });
    vi.stubGlobal("fetch", service);
    const found = holdSyncRun(
      commentsRunner([HOLD_COMMENT, RESUME_COMMENT]).runner,
    );
    expect(await flagApp.run(found.context)).toBe(0);
    expect(service).toHaveBeenCalledTimes(1);
    expect(sentBody(service)).toStrictEqual({
      standing: false,
      since: NOW,
      reason: NO_HOLD_REASON,
    });
  });
});

describe("harness flag app hold-sync takes the hold from the owner's comments only", () => {
  it("ignores a hold all that another login wrote, so the PUT says standing false", async () => {
    const service = stubFlagService(200, { standing: false });
    vi.stubGlobal("fetch", service);
    const stranger = { ...HOLD_COMMENT, author: { login: "someone-else" } };
    const found = holdSyncRun(commentsRunner([stranger]).runner);
    expect(await flagApp.run(found.context)).toBe(0);
    expect(sentBody(service)).toStrictEqual({
      standing: false,
      since: NOW,
      reason: NO_HOLD_REASON,
    });
  });

  it("reads the owner's comments with standingHoldOf and never calls ownerStopOf", async () => {
    const service = stubFlagService(200, ANSWER);
    vi.stubGlobal("fetch", service);
    const found = holdSyncRun(commentsRunner([HOLD_COMMENT]).runner);
    expect(await flagApp.run(found.context)).toBe(0);
    expect(ownerStopOf).not.toHaveBeenCalled();
    expect(sentBody(service)).toStrictEqual({
      standing: true,
      since: HOLD_AT,
      reason: HOLD_COMMENT.url,
    });
  });
});

describe("harness flag app hold-sync prints the service refusal and exits 1", () => {
  it("prints the service code and message with a next step on stderr, and exits 1", async () => {
    vi.stubGlobal(
      "fetch",
      stubFlagService(409, {
        code: "HOLD_STALE",
        message: "The hold all row moved on since your read.",
        retry: false,
        detail: {},
      }),
    );
    const found = holdSyncRun(commentsRunner([HOLD_COMMENT]).runner);
    expect(await flagApp.run(found.context)).toBe(1);
    expect(found.out()).toBe("");
    expect(found.err()).toBe(
      "HOLD_STALE: The hold all row moved on since your read.\nNext: change the call to match the message, then run the command again.\n",
    );
  });
});

describe("harness flag app hold-sync sends nothing when the owner's comments cannot be read", () => {
  it("sends no PUT and exits 1 with the gh cause when gh cannot read the comments", async () => {
    const service = stubFlagService(200, ANSWER);
    vi.stubGlobal("fetch", service);
    const found = holdSyncRun(failingRunner("HTTP 401: Bad credentials"));
    expect(await flagApp.run(found.context)).toBe(1);
    expect(service).not.toHaveBeenCalled();
    expect(found.out()).toBe("");
    expect(found.err()).toBe(
      "Nothing is sent to the flag service, because the owner's comments on the owner-items issue could not be read: gh issue view failed: HTTP 401: Bad credentials. Is gh installed and logged in (gh auth status)?\n",
    );
  });
});

describe("harness flag app hold-sync reads nothing and sends nothing without the flag service settings", () => {
  it("names KORE_FLAG_SERVICE_URL, reads no comments and sends no PUT when the URL is not set", async () => {
    const service = stubFlagService(200, ANSWER);
    vi.stubGlobal("fetch", service);
    const gh = commentsRunner([HOLD_COMMENT]);
    const found = holdSyncRun(gh.runner, {});
    expect(await flagApp.run(found.context)).toBe(1);
    expect(gh.run).not.toHaveBeenCalled();
    expect(service).not.toHaveBeenCalled();
    expect(found.err()).toBe(
      "KORE_FLAG_SERVICE_URL is not set. Set it to the flag service's address, such as https://flags.example.test, then run the command again.\n",
    );
  });
});
