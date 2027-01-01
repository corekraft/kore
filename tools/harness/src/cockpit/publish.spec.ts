import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FileSystem } from "../runtime/index.js";
import { PlanBlockError } from "./plan-block.js";
import { dryRunOf, publishOf } from "./publish.js";
import { buildSnapshot, SnapshotRefusal } from "./snapshot-builder.js";

vi.mock("./snapshot-builder.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./snapshot-builder.js")>()),
  buildSnapshot: vi.fn(),
}));

const NOW = "2026-12-16T09:00:00Z";
const CATALOG_PATH_SUFFIX = "service-plans.txt";
const PLAN_TEXT =
  "## Purpose\n\nShow the demo cockpit.\n\n### Step 0: Add the probe\n\n- [ ] [Open](https://github.com/corekraft/kore/issues/5002)\n";

function isFileSystem(value: unknown): value is FileSystem {
  return typeof value === "object" && value !== null && "readdir" in value && "readFile" in value;
}

function fileSystemWith(
  readdir: () => Promise<string[]>,
  readFile: (path: string) => Promise<unknown>,
): FileSystem {
  const fake = { readdir, readFile };
  if (!isFileSystem(fake)) {
    throw new Error("the fake file system lacks readdir or readFile");
  }
  return fake;
}

function demoFileSystem(plan: unknown = PLAN_TEXT): FileSystem {
  return fileSystemWith(async () => ["demo.yaml"], async (path) =>
    path.endsWith(CATALOG_PATH_SUFFIX) ? "demo demo.md\n" : plan,
  );
}

const ISSUE_5002 = "https://github.com/corekraft/kore/issues/5002";
const GRAPHQL_URL = "https://api.github.com/graphql";
const POST_ENV = {
  COCKPIT_INGEST_URL: "https://ingest.example.test/cockpit",
  ACTIONS_ID_TOKEN_REQUEST_URL: "https://token.example.test/oidc?run=7",
  ACTIONS_ID_TOKEN_REQUEST_TOKEN: "invented",
  GITHUB_TOKEN: "read-token",
};

const POSTED_SNAPSHOT = {
  schemaVersion: 1 as const,
  observedAt: NOW,
  generatedAt: NOW,
  services: [],
  plans: [
    {
      service: "demo",
      purpose: "Show the demo cockpit.",
      source: { file: "infra/plans/demo.md", version: "1" },
      steps: [{} as never],
    },
  ],
  changes: [],
};

const issueNode = (state: string, stateReason: string | null) => ({
  state,
  stateReason,
  blockedBy: { totalCount: 0, pageInfo: { hasNextPage: false }, nodes: [] },
});

function postFetch(
  reply: { status: number; body?: unknown } = {
    status: 200,
    body: issueNode("OPEN", null),
  },
) {
  const calls: { url: string; headers: Record<string, string> }[] = [];
  const fetch = async (input: string | URL, init?: RequestInit) => {
    const url = input.toString();
    calls.push({ url, headers: { ...(init?.headers as Record<string, string>) } });
    if (url === GRAPHQL_URL) {
      if (reply.status !== 200) {
        return new Response(JSON.stringify(reply.body ?? {}), {
          status: reply.status,
        });
      }
      const raw = typeof init?.body === "string" ? init.body : "{}";
      const query = (JSON.parse(raw) as { query?: string }).query ?? "";
      const aliases = [...query.matchAll(/issue(\d+): issue\(number: \d+\)/gu)].map(
        (match) => `issue${match[1]}`,
      );
      return new Response(
        JSON.stringify({
          data: {
            repository: Object.fromEntries(aliases.map((alias) => [alias, reply.body ?? {}])),
          },
        }),
        { status: 200 },
      );
    }
    if (url.includes("token.example.test")) {
      return new Response(JSON.stringify({ value: "invented" }), { status: 200 });
    }
    return new Response("", { status: 202 });
  };
  return { fetch, calls };
}

beforeEach(() => { vi.mocked(buildSnapshot).mockReset(); });

describe("dryRunOf refuses a catalog line whose plan file is missing", () => {
  it("names the missing plan file and the catalog line to fix, and never reaches the builder", async () => {
    const fs = fileSystemWith(
      async () => ["demo.yaml"],
      async (path) => {
        if (path.endsWith(CATALOG_PATH_SUFFIX)) {
          return "demo demo.md\n";
        }
        throw Object.assign(new Error(`ENOENT: ${path}`), { code: "ENOENT" });
      },
    );

    expect(await dryRunOf(fs, "/repo", NOW)).toEqual({
      ok: false,
      stderr: [
        "infra/plans/demo.md is named for the service demo in tools/kore/src/config/service-plans.txt, but no such file exists. Add the plan file, or remove its line from the catalog.\n",
      ],
    });
    expect(buildSnapshot).not.toHaveBeenCalled();
  });
});

describe("dryRunOf lets an unexpected error through instead of reporting it as a plan problem", () => {
  it("rejects with the TypeError when the builder throws one", async () => {
    vi.mocked(buildSnapshot).mockImplementation(() => {
      throw new TypeError("plan text is not a string");
    });

    await expect(dryRunOf(demoFileSystem(), "/repo", NOW)).rejects.toThrow(
      TypeError,
    );
  });
});

describe("dryRunOf prints the snapshot the builder returns", () => {
  it("passes each planned service to the builder and prints its snapshot as indented JSON", async () => {
    const snapshot = {
      schemaVersion: 1 as const,
      observedAt: NOW,
      generatedAt: NOW,
      services: [],
      plans: [],
      changes: [],
    };
    vi.mocked(buildSnapshot).mockReturnValue(snapshot);

    const outcome = await dryRunOf(demoFileSystem(), "/repo", NOW);

    expect({
      outcome,
      input: vi.mocked(buildSnapshot).mock.calls[0]?.[0],
    }).toEqual({
      outcome: { ok: true, stdout: `${JSON.stringify(snapshot, null, 2)}\n` },
      input: {
        observedAt: NOW,
        plans: [{ service: "demo", planFile: "demo.md", text: PLAN_TEXT }],
        onLeftOut: expect.any(Function),
      },
    });
  });
});

describe("dryRunOf turns each refusal of the builder into the lines the user reads", () => {
  it("prints a refused line that names the broken rule and its fix for each refused path", async () => {
    const path = "$.plans[0].steps[0].title";
    vi.mocked(buildSnapshot).mockImplementation(() => {
      throw new SnapshotRefusal([path], [], new Map([[path, ["ipv4"]]]));
    });

    expect(await dryRunOf(demoFileSystem(), "/repo", NOW)).toEqual({
      ok: false,
      stderr: [
        "refused: $.plans[0].steps[0].title breaks the rule ipv4. Remove the IPv4 network address. No snapshot is printed; reword that text in the plan, then run the command again.\n",
      ],
    });
  });

  it("prints one refused line for each rule that a refused path breaks", async () => {
    const path = "$.plans[0].steps[0].title";
    vi.mocked(buildSnapshot).mockImplementation(() => {
      throw new SnapshotRefusal(
        [path],
        [],
        new Map([[path, ["home-path", "path-start"]]]),
      );
    });

    expect(await dryRunOf(demoFileSystem(), "/repo", NOW)).toEqual({
      ok: false,
      stderr: [
        "refused: $.plans[0].steps[0].title breaks the rule home-path. Remove the file path that starts at a home folder. No snapshot is printed; reword that text in the plan, then run the command again.\n",
        "refused: $.plans[0].steps[0].title breaks the rule path-start. Reword a word that starts with /. No snapshot is printed; reword that text in the plan, then run the command again.\n",
      ],
    });
  });

  it("prints each schema problem the builder refuses, one per line", async () => {
    vi.mocked(buildSnapshot).mockImplementation(() => {
      throw new SnapshotRefusal(
        [],
        [
          "$.plans[0].steps[0].title is 81 characters, over the 80-character limit. Shorten it.",
        ],
        new Map(),
      );
    });

    expect(await dryRunOf(demoFileSystem(), "/repo", NOW)).toEqual({
      ok: false,
      stderr: [
        "$.plans[0].steps[0].title is 81 characters, over the 80-character limit. Shorten it.\n",
      ],
    });
  });

  it("prints the plan error the builder raises, naming the file to fix", async () => {
    vi.mocked(buildSnapshot).mockImplementation(() => {
      throw new PlanBlockError(
        'infra/plans/demo.md has no Purpose section. Add a "## Purpose" heading with a first sentence under it.',
      );
    });

    expect(await dryRunOf(demoFileSystem(), "/repo", NOW)).toEqual({
      ok: false,
      stderr: [
        'infra/plans/demo.md has no Purpose section. Add a "## Purpose" heading with a first sentence under it.\n',
      ],
    });
  });
});

describe("the output holds each notice of a left-out step link", () => {
  const SNAPSHOT = {
    schemaVersion: 1 as const,
    observedAt: NOW,
    generatedAt: NOW,
    services: [],
    plans: [],
    changes: [],
  };

  beforeEach(() => {
    vi.mocked(buildSnapshot).mockImplementation((input) => {
      input.onLeftOut?.("left out\n");
      return {
        ...SNAPSHOT,
        plans: [
          {
            service: "demo",
            purpose: "Show the demo cockpit.",
            source: { file: "demo.md", version: "1" },
            steps: [{} as never],
          },
        ],
      };
    });
  });

  it("on a dry run", async () => {
    const outcome = await dryRunOf(demoFileSystem(), "/repo", NOW);

    expect(outcome).toMatchObject({ ok: true, stderr: ["left out\n"] });
  });

  it("on a post", async () => {
    const outcome = await publishOf(
      demoFileSystem(),
      "/repo",
      NOW,
      POST_ENV,
      postFetch().fetch,
    );

    expect(outcome).toMatchObject({
      ok: true,
      stderr: ["left out\n", expect.stringContaining("The post body is")],
    });
  });
});

describe("publishOf reads each plan ticket from GitHub with GITHUB_TOKEN", () => {
  it("passes the ticket state to the snapshot builder", async () => {
    vi.mocked(buildSnapshot).mockReturnValue(POSTED_SNAPSHOT);
    const { fetch, calls } = postFetch({
      status: 200,
      body: issueNode("CLOSED", "COMPLETED"),
    });

    await publishOf(demoFileSystem(), "/repo", NOW, POST_ENV, fetch);

    const input = vi.mocked(buildSnapshot).mock.calls[0]?.[0];
    expect({
      facts: [...(input?.tickets ?? new Map()).entries()],
      authorization: calls.find((call) => call.url === GRAPHQL_URL)?.headers
        .authorization,
    }).toEqual({
      facts: [[ISSUE_5002, { state: "completed", blockedBy: [] }]],
      authorization: "Bearer read-token",
    });
  });

  it("warns on stderr and passes no fact when GitHub read fails, so the step reads the box", async () => {
    vi.mocked(buildSnapshot).mockReturnValue(POSTED_SNAPSHOT);
    const { fetch } = postFetch({ status: 500 });

    const outcome = await publishOf(
      demoFileSystem(),
      "/repo",
      NOW,
      POST_ENV,
      fetch,
    );

    const input = vi.mocked(buildSnapshot).mock.calls[0]?.[0];
    expect({
      hasFact: input?.tickets?.has(ISSUE_5002) ?? false,
      ok: outcome.ok,
      firstError: outcome.stderr?.[0],
    }).toEqual({
      hasFact: false,
      ok: true,
      firstError:
        "Could not read the ticket https://github.com/corekraft/kore/issues/5002 from GitHub (status 500). The plan uses the tick box of that ticket instead. Check that GITHUB_TOKEN can read issues, and that the network is up, then run the command again.\n",
    });
  });
});
