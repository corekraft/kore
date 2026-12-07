import { describe, expect, it } from "vitest";
import { run } from "../src/cli/index.js";
import type { RunOptions, RunResult, Runner } from "../src/runtime/index.js";
import { ledgerEvents, ledgerHarness } from "../src/testing/index.js";
import { B903, B904, B906 } from "./decision-inbox-support.js";

const OWNER_ISSUE = 1923;
const LISTING = "contents/decisions?ref=owner-pages";
const LISTING_CAUSE = "HTTP 502: the owner-pages listing is down";
const COMMIT_CAUSE = "HTTP 500: the commit of this page cannot be read";
const MARKERS = `<!-- two-way-digest:start -->\n<!-- two-way-digest:end -->\n<!-- decision-inbox:start -->\n<!-- decision-inbox:end -->\n`;

interface Item {
  readonly number: number;
  readonly body: string;
  readonly labels: readonly string[];
}

const ITEMS: readonly Item[] = [
  {
    number: OWNER_ISSUE,
    body: "the owner board",
    labels: ["ready-for-human", "shape:decision"],
  },
  { number: 2300, body: B903, labels: ["shape:decision"] },
  { number: 2301, body: B904, labels: ["shape:decision"] },
  { number: 2302, body: B904, labels: ["shape:decision", "paused"] },
  { number: 2303, body: B906, labels: ["shape:decision"] },
  { number: 2304, body: "a task", labels: ["ready-for-human"] },
];

const PAGED = [2300, 2301];

interface Scene {
  readonly gate: boolean;
  readonly listingFails?: boolean;
  readonly commitFails?: number;
}

const ok = (stdout: unknown): RunResult => ({
  stdout: typeof stdout === "string" ? stdout : JSON.stringify(stdout),
  stderr: "",
  code: 0,
});

const failed = (stderr: string): RunResult => ({
  stdout: "",
  stderr,
  code: 1,
});

const labelsOf = (item: Item) => item.labels.map((name) => ({ name }));

function openPage() {
  return {
    totalCount: ITEMS.length,
    pageInfo: { hasNextPage: false, endCursor: null },
    nodes: ITEMS.map((item) => ({
      number: item.number,
      state: "OPEN",
      body: item.body,
      createdAt: "2026-11-20T08:00:00Z",
      labels: { totalCount: item.labels.length, nodes: labelsOf(item) },
      assignees: { totalCount: 0, nodes: [] },
      blockedBy: { totalCount: 0, nodes: [] },
    })),
  };
}

function graphql(args: readonly string[]): RunResult {
  const query = args.find((arg) => arg.startsWith("query=")) ?? "";
  if (query.includes("issues(states: OPEN")) {
    return ok({ data: { repository: { issues: openPage() } } });
  }
  if (query.includes("lastEditedAt")) {
    const issue = { createdAt: "2026-11-20T08:00:00Z", lastEditedAt: null };
    return ok({ data: { repository: { issue } } });
  }
  return failed(`unexpected graphql query: ${query.slice(0, 80)}`);
}

function api(args: readonly string[], scene: Scene): RunResult {
  const path = args.at(-1) ?? "";
  if (path.includes(LISTING)) {
    return scene.listingFails === true
      ? failed(LISTING_CAUSE)
      : ok(PAGED.map((number) => ({ name: `${number}.html` })));
  }
  if (path.includes("sha=owner-pages")) {
    return path.includes(`decisions/${scene.commitFails}.html`)
      ? failed(COMMIT_CAUSE)
      : ok([{ commit: { committer: { date: "2026-11-25T08:00:00Z" } } }]);
  }
  return ok([]);
}

function issueCall(args: readonly string[], body: string): RunResult {
  if (args[1] === "list") {
    return ok(
      ITEMS.map((item) => ({
        number: item.number,
        title: `Item ${item.number}`,
        url: `https://github.com/corekraft/kore/issues/${item.number}`,
        labels: labelsOf(item),
      })),
    );
  }
  if (args[1] === "view") {
    const number = Number(args[2]);
    const fields = args[args.indexOf("--json") + 1];
    if (fields === "body") {
      return ok({ body });
    }
    const title = number === OWNER_ISSUE ? "Owner items" : `Item ${number}`;
    return ok({ title, comments: [] });
  }
  return ok("");
}

function ghAnswer(
  args: readonly string[],
  scene: Scene,
  body: string,
): RunResult {
  if (args[0] === "repo") {
    return ok({ nameWithOwner: "corekraft/kore" });
  }
  if (args[0] === "issue") {
    return issueCall(args, body);
  }
  if (args[0] === "api") {
    return args[1] === "graphql" ? graphql(args) : api(args, scene);
  }
  return ok([]);
}

async function inbox(scene: Scene, ...flags: readonly string[]) {
  const harness = ledgerHarness();
  harness.fs.files.set(
    "/repo/infra/environments/local/environment.yaml",
    JSON.stringify({ features: { "owner-page-gate": scene.gate } }),
  );
  const written: string[] = [];
  const runner: Runner = {
    run(command: string, args: readonly string[], options?: RunOptions) {
      if (command === "git") {
        return Promise.resolve(
          ok(args.includes("--git-common-dir") ? "/repo/.git\n" : ""),
        );
      }
      if (args[0] === "issue" && args[1] === "edit") {
        written.push(options?.input ?? "");
      }
      return Promise.resolve(ghAnswer(args, scene, written.at(-1) ?? MARKERS));
    },
  };
  const code = await run(["decision", "inbox", ...flags], {
    ...harness.deps,
    runner,
  });
  return {
    code,
    written,
    out: harness.out(),
    err: harness.err(),
    events: ledgerEvents(harness.fs.files)
      .filter((event) => event["kind"] === "decision.page-warned")
      .map((event) => `${String(event["number"])} ${String(event["label"])}`),
  };
}

describe("decision inbox when the owner-pages listing fails", () => {
  it("with the gate on, exits 1, names the cause and writes neither the issue nor the ledger", async () => {
    const result = await inbox({ gate: true, listingFails: true });

    expect(result.code).toBe(1);
    expect(result.err).toContain(LISTING_CAUSE);
    expect(result.written).toEqual([]);
    expect(result.events).toEqual([]);
    expect(result.out).toBe("");
  });

  it("with the gate off, warns on stderr and writes every row as before", async () => {
    const result = await inbox({ gate: false, listingFails: true });

    expect(result.code).toBe(0);
    expect(result.err).toContain(LISTING_CAUSE);
    expect(result.written).toHaveLength(1);
    expect(result.written[0]).toContain("- #2300 ");
    expect(result.written[0]).toContain("- #2301 ");
    expect(result.written[0]).toContain("- #2302 ");
    expect(result.written[0]).not.toContain("Withheld");
    expect(result.written[0]).not.toContain("Decision page:");
  });

  it("with the gate off, gives null, not an empty list, under both page fields", async () => {
    const result = await inbox(
      { gate: false, listingFails: true },
      "--dry-run",
      "--json",
    );

    expect(JSON.parse(result.out)).toMatchObject({
      withoutPage: null,
      unknownPage: null,
    });
  });
});

describe("decision inbox with the gate on when one item's page cannot be read", () => {
  it("withholds only that item, writes the other rows and names its cause", async () => {
    const result = await inbox({ gate: true, commitFails: 2301 });

    expect(result.code).toBe(0);
    expect(result.written).toHaveLength(1);
    expect(result.written[0]).toContain("- #2300 ");
    expect(result.written[0]).not.toContain("- #2301 ");
    expect(result.written[0]).toContain(
      "Withheld until its decision page can be read: #2301.",
    );
    expect(result.err).toContain(COMMIT_CAUSE);
  });

  it("names each withheld item in the list, marks the incomplete brief, and puts the unread one in its own field", async () => {
    const result = await inbox(
      { gate: true, commitFails: 2301 },
      "--dry-run",
      "--json",
    );

    const printed = JSON.parse(result.out) as {
      withoutPage: unknown;
      unknownPage: { number: number; cause: string }[];
    };
    expect(printed.withoutPage).toEqual([
      { number: 2302 },
      { number: 2303, incomplete: true },
      { number: 2304, label: "ready-for-human" },
    ]);
    expect(printed.unknownPage.map(({ number }) => number)).toEqual([2301]);
    expect(printed.unknownPage[0]?.cause).toContain(COMMIT_CAUSE);
    expect(result.written).toEqual([]);
  });
});

describe("decision inbox with the gate off records what the gate would withhold", () => {
  it("records an event for the incomplete brief beside the one for the missing page, and still writes both rows", async () => {
    const result = await inbox({ gate: false });

    expect(result.code).toBe(0);
    expect(result.events).toEqual([
      "2302 missing decision inbox",
      "2303 incomplete decision inbox",
    ]);
    expect(result.err).toContain("#2303");
    expect(result.written[0]).toContain("- #2303 ");
  });
});

describe("decision inbox with the owner-items issue open as a shape:decision issue", () => {
  it.each([false, true])(
    "keeps its row in the block, and neither warns nor records for it, with the gate %s",
    async (gate) => {
      const result = await inbox({ gate });

      expect(result.code).toBe(0);
      expect(result.written[0]).toContain(`- #${OWNER_ISSUE} `);
      expect(result.err).not.toContain(`#${OWNER_ISSUE}`);
      expect(
        result.events.filter((event) => event.startsWith(`${OWNER_ISSUE} `)),
      ).toEqual([]);
    },
  );

  it("with the gate on, names it in no withheld line and not in the list", async () => {
    const result = await inbox({ gate: true });

    expect(result.written[0]).toContain(
      "Withheld until the factory completes the brief: #2303.",
    );
    expect(result.written[0]).not.toMatch(
      new RegExp(`Withheld.*#${OWNER_ISSUE}`),
    );
    expect(result.out).toContain("Items with no current decision page: #2302");
    expect(result.out).not.toMatch(
      new RegExp(`no current decision page:.*#${OWNER_ISSUE}`),
    );
  });
});
