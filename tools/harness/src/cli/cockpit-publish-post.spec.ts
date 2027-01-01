import { describe, expect, it, vi } from "vitest";
import type { FileSystem } from "../runtime/index.js";
import { fakeContext } from "./command-support.js";
import { cockpitCommands } from "./cockpit-commands.js";

const PLAN_PATH = "/repo/infra/plans/24-undercurrent-cockpit.md";
const CATALOG_PATH = "/repo/tools/kore/src/config/service-plans.txt";
const PLAN = [
  "## Purpose",
  "",
  "Show the cockpit of Undercurrent.",
  "",
  "### Step 0: Add the probe",
  "",
  "- [x] [Shipped](https://github.com/corekraft/kore/issues/5001)",
  "",
].join("\n");

const NONPROD_INGEST =
  "https://undercurrent.platform.nonprod.corekraft.ca/api/cockpit/snapshots";
const PROD_INGEST =
  "https://undercurrent.platform.corekraft.ca/api/cockpit/snapshots";

const POST_ENV = {
  COCKPIT_PUBLISH: "1",
  COCKPIT_TARGET: "nonprod",
  ACTIONS_ID_TOKEN_REQUEST_URL: "https://token.example.test/oidc?run=7",
  ACTIONS_ID_TOKEN_REQUEST_TOKEN: "runner-request-secret",
  GITHUB_TOKEN: "github-read-secret",
};
const OIDC_TOKEN = "oidc-token-secret";

const GRAPHQL_URL = "https://api.github.com/graphql";
const issueNode = (state: string, stateReason: string | null) => ({
  state,
  stateReason,
  blockedBy: {
    totalCount: 0,
    pageInfo: { hasNextPage: false },
    nodes: [],
  },
});

interface IssueReply {
  status: number;
  body?: unknown;
}

function numbersOf(query: string): number[] {
  return [...query.matchAll(/issue\d+: issue\(number: (\d+)\)/gu)].map(
    (match) => Number(match[1]),
  );
}

function fetchWithIngest(
  ingestStatus: number,
  issues: Record<number, IssueReply> = {
    5001: {
      status: 200,
      body: issueNode("CLOSED", "COMPLETED"),
    },
  },
) {
  return vi.fn(async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    if (url === GRAPHQL_URL) {
      const raw = typeof init?.body === "string" ? init.body : "{}";
      const query = (JSON.parse(raw) as { query?: string }).query ?? "";
      const numbers = numbersOf(query);
      const repository: Record<string, unknown> = {};
      for (const [index, number] of numbers.entries()) {
        const reply = issues[number] ?? { status: 500 };
        if (reply.status !== 200) {
          return new Response(JSON.stringify(reply.body ?? {}), {
            status: reply.status,
          });
        }
        repository[`issue${index}`] = reply.body;
      }
      return new Response(
        JSON.stringify({ data: { repository } }),
        { status: 200 },
      );
    }
    if (url.startsWith("https://api.github.com/")) {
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
    return new Response("", { status: ingestStatus });
  });
}

function postOrTokenCalls(fetch: ReturnType<typeof fetchWithIngest>): number {
  return fetch.mock.calls.filter(
    ([input]) => !String(input).startsWith("https://api.github.com/"),
  ).length;
}

function postWith(
  env: Record<string, string>,
  plan: string = PLAN,
  catalog = "undercurrent 24-undercurrent-cockpit.md\n",
) {
  const found = fakeContext({ options: {} });
  found.deps.fs = {
    readFile: vi.fn(async (path: string) => {
      if (path === CATALOG_PATH) {
        return catalog;
      }
      if (path === PLAN_PATH) {
        return plan;
      }
      throw Object.assign(new Error(`ENOENT: ${path}`), { code: "ENOENT" });
    }),
    readdir: vi.fn(async () => ["undercurrent.yaml"]),
  } as unknown as FileSystem;
  found.deps.env = env;
  return found;
}

describe("harness cockpit publish posts the snapshot with the runner's OIDC token as bearer token", () => {
  it("posts once to the nonprod ingest address, exits 0 and prints no token", async () => {
    const fetch = fetchWithIngest(202);
    vi.stubGlobal("fetch", fetch);
    const found = postWith(POST_ENV);

    const code = await cockpitCommands["publish"]!.run(found.context);

    const calls = fetch.mock.calls;
    const ingest = calls.find(([input]) => String(input) === NONPROD_INGEST);
    const init: RequestInit = ingest?.[1] ?? {};
    const bytes = new TextEncoder().encode(init.body as string).length;
    expect({
      code,
      out: found.out(),
      err: found.err(),
      method: init.method,
      authorization: (init.headers as Record<string, string>).authorization,
      plans: JSON.parse(init.body as string).plans.map(
        (plan: { service: string }) => plan.service,
      ),
    }).toEqual({
      code: 0,
      out: "Posted the snapshot of 1 service to Undercurrent (status 202).\n",
      err: `The post body is ${bytes} bytes.\n`,
      method: "POST",
      authorization: `Bearer ${OIDC_TOKEN}`,
      plans: ["undercurrent"],
    });
    vi.unstubAllGlobals();
  });
});

describe("harness cockpit publish refuses to post a plan with no steps, or a catalog with no plan", () => {
  it("exits 1, posts nothing and names the plan file when a plan has no steps", async () => {
    const fetch = fetchWithIngest(202);
    vi.stubGlobal("fetch", fetch);
    const found = postWith(
      POST_ENV,
      "## Purpose\n\nShow the cockpit of Undercurrent.\n",
    );

    const code = await cockpitCommands["publish"]!.run(found.context);

    expect({
      code,
      out: found.out(),
      err: found.err(),
      fetchCalls: postOrTokenCalls(fetch),
    }).toEqual({
      code: 1,
      out: "",
      err: 'infra/plans/24-undercurrent-cockpit.md has no steps. Add a step under a "### Step" heading, or remove the plan from the catalog. Nothing is posted.\n',
      fetchCalls: 0,
    });
    vi.unstubAllGlobals();
  });

  it("exits 1, posts nothing and names the catalog when no service has a plan", async () => {
    const fetch = fetchWithIngest(202);
    vi.stubGlobal("fetch", fetch);
    const found = postWith(POST_ENV, PLAN, "");

    const code = await cockpitCommands["publish"]!.run(found.context);

    expect({
      code,
      out: found.out(),
      err: found.err(),
      fetchCalls: postOrTokenCalls(fetch),
    }).toEqual({
      code: 1,
      out: "",
      err: "No service has a plan in tools/kore/src/config/service-plans.txt, so there is nothing to post. Add a service and its plan file to that catalog, then run the command again. Nothing is posted.\n",
      fetchCalls: 0,
    });
    vi.unstubAllGlobals();
  });
});

describe("harness cockpit publish refuses to post what it cannot send", () => {
  it("exits 1, posts nothing and prints the refused path when a plan holds a token", async () => {
    const fetch = fetchWithIngest(202);
    vi.stubGlobal("fetch", fetch);
    const found = postWith(POST_ENV, PLAN.replace("Add the probe", "Rotate ghp_abc123"));

    const code = await cockpitCommands["publish"]!.run(found.context);

    expect({
      code,
      out: found.out(),
      err: found.err(),
      fetchCalls: postOrTokenCalls(fetch),
    }).toEqual({
      code: 1,
      out: "",
      err: "refused: $.plans[0].steps[0].title breaks the rule token-fragment. Remove the token prefix or the key header. Nothing is posted; reword that text in the plan, then run the command again.\n",
      fetchCalls: 0,
    });
    vi.unstubAllGlobals();
  });

  it("exits 1 and names COCKPIT_TARGET when the target is not a target", async () => {
    const fetch = fetchWithIngest(202);
    vi.stubGlobal("fetch", fetch);
    const found = postWith({ ...POST_ENV, COCKPIT_TARGET: "staging" });

    const code = await cockpitCommands["publish"]!.run(found.context);

    expect({
      code,
      err: found.err(),
      fetchCalls: postOrTokenCalls(fetch),
    }).toEqual({
      code: 1,
      err: 'COCKPIT_TARGET is "staging", which is not a target. Set it to nonprod or prod, or unset it to use COCKPIT_INGEST_URL if it is set, then run the command again. Nothing is posted.\n',
      fetchCalls: 0,
    });
    vi.unstubAllGlobals();
  });

  it("posts to the prod ingest address when the target is prod, and the body names neither host", async () => {
    const fetch = fetchWithIngest(202);
    vi.stubGlobal("fetch", fetch);
    const found = postWith({ ...POST_ENV, COCKPIT_TARGET: "prod" });

    await cockpitCommands["publish"]!.run(found.context);

    const calls = fetch.mock.calls;
    const ingest = calls.find(([input]) => String(input) === PROD_INGEST);
    const body = (ingest?.[1]?.body as string | undefined) ?? "";
    expect({
      posted: ingest !== undefined,
      namesProdHost: body.includes("undercurrent.platform.corekraft.ca"),
      namesNonprodHost: body.includes("nonprod.corekraft.ca"),
    }).toStrictEqual({
      posted: true,
      namesProdHost: false,
      namesNonprodHost: false,
    });
    vi.unstubAllGlobals();
  });

  it("exits 1 with the status and no token when Undercurrent refuses the snapshot", async () => {
    const fetch = fetchWithIngest(401);
    vi.stubGlobal("fetch", fetch);
    const found = postWith(POST_ENV);

    const code = await cockpitCommands["publish"]!.run(found.context);

    expect({ code, out: found.out(), err: found.err() }).toEqual({
      code: 1,
      out: "",
      err: "Undercurrent refused the snapshot with status 401. Check the ingest route, then run the command again.\n",
    });
    vi.unstubAllGlobals();
  });
});

describe("harness cockpit publish refuses to post when no ingest address is set", () => {
  it("exits 1, names the target to set and makes no request when neither COCKPIT_TARGET nor COCKPIT_INGEST_URL is set", async () => {
    const fetch = fetchWithIngest(202);
    vi.stubGlobal("fetch", fetch);
    const { COCKPIT_TARGET: _unset, ...withoutTarget } = POST_ENV;
    const found = postWith(withoutTarget);

    const code = await cockpitCommands["publish"]!.run(found.context);

    expect({
      code,
      err: found.err(),
      fetchCalls: postOrTokenCalls(fetch),
    }).toEqual({
      code: 1,
      err: "Neither COCKPIT_TARGET nor COCKPIT_INGEST_URL is set. Set COCKPIT_TARGET to nonprod or prod, or set COCKPIT_INGEST_URL, then run the command again. Nothing is posted.\n",
      fetchCalls: 0,
    });
    vi.unstubAllGlobals();
  });
});
