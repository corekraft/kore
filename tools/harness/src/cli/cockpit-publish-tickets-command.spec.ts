import { afterEach, describe, expect, it, vi } from "vitest";
import type { FileSystem } from "../runtime/index.js";
import { fakeContext } from "./command-support.js";
import { cockpitCommands } from "./cockpit-commands.js";

const PLAN_PATH = "/repo/infra/plans/24-undercurrent-cockpit.md";
const CATALOG_PATH = "/repo/tools/kore/src/config/service-plans.txt";
const NONPROD_INGEST =
  "https://undercurrent.platform.nonprod.corekraft.ca/api/cockpit/snapshots";
const ISSUE_API = "https://api.github.com/repos/corekraft/kore/issues/";
const POST_ENV = {
  COCKPIT_PUBLISH: "1",
  COCKPIT_TARGET: "nonprod",
  ACTIONS_ID_TOKEN_REQUEST_URL: "https://token.example.test/oidc?run=7",
  ACTIONS_ID_TOKEN_REQUEST_TOKEN: "runner-request-secret",
  GITHUB_TOKEN: "github-read-secret",
};
const OIDC_TOKEN = "oidc-token-secret";

interface IssueReply {
  status: number;
  body?: unknown;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

function planText(stepTitle: string, item: string): string {
  return [
    "## Purpose",
    "",
    "Show the cockpit of Undercurrent.",
    "",
    `### Step 0: ${stepTitle}`,
    "",
    item,
    "",
  ].join("\n");
}

function postWith(plan: string) {
  const found = fakeContext({ options: {} });
  found.deps.fs = {
    readFile: vi.fn(async (path: string) => {
      if (path === CATALOG_PATH) {
        return "undercurrent 24-undercurrent-cockpit.md\n";
      }
      if (path === PLAN_PATH) {
        return plan;
      }
      throw Object.assign(new Error(`ENOENT: ${path}`), { code: "ENOENT" });
    }),
    readdir: vi.fn(async () => ["undercurrent.yaml"]),
  } as unknown as FileSystem;
  found.deps.env = POST_ENV;
  return found;
}

function fetchWithIngest(issues: Record<number, IssueReply>) {
  return vi.fn(async (input: string | URL, _init?: RequestInit) => {
    const url = String(input);
    if (url.startsWith("https://api.github.com/")) {
      if (url.endsWith("/dependencies/blocked_by")) {
        return new Response("[]", { status: 200 });
      }
      const number = Number(/\/issues\/(\d+)$/.exec(url)?.[1]);
      const reply = issues[number] ?? { status: 500 };
      return new Response(JSON.stringify(reply.body ?? {}), {
        status: reply.status,
      });
    }
    if (url.includes("token.example.test")) {
      return new Response(JSON.stringify({ value: OIDC_TOKEN }), {
        status: 200,
      });
    }
    return new Response("", { status: 202 });
  });
}

function postedBodyOf(fetch: ReturnType<typeof fetchWithIngest>): string {
  const post = fetch.mock.calls.find(
    ([input]) => String(input) === NONPROD_INGEST,
  );
  const body = post?.[1]?.body;
  if (typeof body !== "string") {
    throw new Error("no snapshot body was posted");
  }
  return body;
}

function githubAuthorization(
  fetch: ReturnType<typeof fetchWithIngest>,
  issue: number,
): string | undefined {
  const call = fetch.mock.calls.find(
    ([input]) => String(input) === `${ISSUE_API}${issue}`,
  );
  const headers = (call?.[1]?.headers ?? {}) as Record<string, string>;
  return headers.authorization;
}

describe("harness cockpit publish reads a closed completed ticket under an open box as done", () => {
  it("posts the step as done and sends the GitHub token", async () => {
    const fetch = fetchWithIngest({
      5001: {
        status: 200,
        body: { state: "closed", state_reason: "completed" },
      },
    });
    vi.stubGlobal("fetch", fetch);
    const found = postWith(
      planText(
        "Add the probe",
        "- [ ] [Done work](https://github.com/corekraft/kore/issues/5001)",
      ),
    );

    const code = await cockpitCommands["publish"]!.run(found.context);

    const body = JSON.parse(postedBodyOf(fetch));
    expect({
      code,
      state: body.plans[0].steps[0].state,
      authorization: githubAuthorization(fetch, 5001),
      warning: found.err().includes("Could not read"),
    }).toEqual({
      code: 0,
      state: "done",
      authorization: "Bearer github-read-secret",
      warning: false,
    });
  });
});

describe("harness cockpit publish reads a closed not-planned ticket as not done", () => {
  it("posts the step as later even while its box is ticked", async () => {
    const fetch = fetchWithIngest({
      5002: {
        status: 200,
        body: { state: "closed", state_reason: "not_planned" },
      },
    });
    vi.stubGlobal("fetch", fetch);
    const found = postWith(
      planText(
        "Drop the probe",
        "- [x] [Dropped work](https://github.com/corekraft/kore/issues/5002)",
      ),
    );

    const code = await cockpitCommands["publish"]!.run(found.context);

    const body = JSON.parse(postedBodyOf(fetch));
    expect({ code, state: body.plans[0].steps[0].state }).toEqual({
      code: 0,
      state: "later",
    });
  });
});

describe("harness cockpit publish falls back to the box when a GitHub read fails", () => {
  it("posts the box state and says so on stderr", async () => {
    const fetch = fetchWithIngest({ 5002: { status: 500 } });
    vi.stubGlobal("fetch", fetch);
    const found = postWith(
      planText(
        "Add the probe",
        "- [ ] [Open work](https://github.com/corekraft/kore/issues/5002)",
      ),
    );

    const code = await cockpitCommands["publish"]!.run(found.context);

    const body = postedBodyOf(fetch);
    const bytes = new TextEncoder().encode(body).length;
    expect({
      code,
      state: JSON.parse(body).plans[0].steps[0].state,
      err: found.err(),
    }).toEqual({
      code: 0,
      state: "later",
      err: `Could not read issue #5002 from GitHub (status 500). The plan uses the tick box of that ticket instead. Check that GITHUB_TOKEN can read issues, and that the network is up, then run the command again.\nThe post body is ${bytes} bytes.\n`,
    });
  });
});
