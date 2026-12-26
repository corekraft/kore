import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  checkedLaneRecordOf,
  unsafeTextsOf,
  type LaneReadInput,
} from "./lane-publish.js";

const NOW = "2026-03-04T10:00:00.000Z";
const STATE = "/lanes/undercurrent-lead.state";
const HANDOFF = "/lanes/handoff/undercurrent-lead.md";
const STALE = "/lanes/undercurrent-lead.handoff.md";

const section = (...lines: string[]) =>
  ["## Cockpit", "Goal: An invented goal", ...lines].join("\n");

const PULL = {
  number: 11,
  title: "feat: invented change",
  url: "https://github.com/corekraft/kore/pull/11",
  headRefName: "writer-one",
  isCrossRepository: false,
  commits: { nodes: [] },
};

const TERMINALS = [
  { id: "t1", name: "undercurrent-lead", state: "live" as const },
  {
    id: "t2",
    name: "writer-one",
    parent: "t1",
    state: "live" as const,
  },
  { id: "t3", name: "far", state: "live" as const },
].map((each) => ({ ...each, labels: {}, cwd: "/" }));

const ownerCheck = await vi.importActual<{
  OWNER_NAMES: string[];
  run: (
    args: string[],
    read: (file: string) => string,
  ) => { code: number; lines: string[] };
}>("../../../../apps/undercurrent/schema/check-factory-redaction.mjs");
const OWNER = ownerCheck.OWNER_NAMES.at(-1)!;
const TOKEN = ["gh", "p_", "0".repeat(16)].join("");

interface Fake {
  title?: string;
  files?: Record<string, string | undefined>;
  handoff?: string;
  redaction?: string;
  schema?: string;
  graphqlCode?: number;
  terminalError?: { message: string; hint?: string };
  getError?: "not-found" | "unavailable";
  silent?: "api";
}

function reading(fake: Fake = {}) {
  const files = new Map(
    Object.entries({
      [STATE]: "",
      [STALE]: "## Cockpit\nGoal: stale\nNow: stale",
      [HANDOFF]: fake.handoff ?? section("Now: An invented step"),
      ...fake.files,
    }).filter((each): each is [string, string] => each[1] !== undefined),
  );
  const answer = (stderr?: string) => ({
    code: stderr === undefined ? 0 : 1,
    stdout: "",
    stderr: stderr ?? "",
  });
  const checked: string[] = [];
  const limits: (number | undefined)[] = [];
  const input: LaneReadInput = {
    fs: {
      readFile: async (path) => files.get(path)!,
      writeFile: async (path, content) => void files.set(path, content),
      remove: async (path) => void files.delete(path),
      exists: async (path) => files.has(path),
      mtimeMs: async (path) =>
        Date.parse(path === STATE ? "2026-03-04T09:59:00Z" : "2026-03-01Z"),
    },
    runner: {
      run: async (_command, args, options) => {
        limits.push(options?.timeoutMs);
        if (fake.silent === args[0]) {
          return { code: 124, stdout: "", stderr: "timed out" };
        }
        if (args[0] === "api") {
          const title = fake.title ?? PULL.title;
          const open = { nodes: [{ ...PULL, title }] };
          const data = { repository: { open, merged: { nodes: [] } } };
          const stdout = JSON.stringify({ data });
          return {
            code: fake.graphqlCode ?? 0,
            stdout,
            stderr: "API rate limit exceeded\n",
          };
        }
        checked.push(args.at(-1)!);
        const script = args[0]!;
        if (
          script.endsWith("check-factory-redaction.mjs") &&
          fake.redaction === undefined
        ) {
          const { code, lines } = ownerCheck.run(args.slice(1), (file) =>
            files.get(file)!,
          );
          return { code, stdout: "", stderr: `${lines.join("\n")}\n` };
        }
        return answer(
          script.endsWith("check-cli.mjs") ? fake.schema : fake.redaction,
        );
      },
    },
    clock: { now: () => new Date(NOW) },
    terminals: {
      list: async () =>
        fake.terminalError === undefined
          ? TERMINALS
          : { error: { kind: "unavailable", ...fake.terminalError } },
      get: async (id) =>
        fake.getError === undefined
          ? { ...TERMINALS[0]!, id, name: "far", createdMs: Date.parse(NOW) }
          : { error: { kind: fake.getError, message: "no answer" } },
    },
    sessionOf: async () => ({ role: "writer", terminal: "t2", createdAt: NOW }),
    root: "/repo",
    lanesDir: "/lanes",
  };
  return { run: () => checkedLaneRecordOf(input), files, checked, limits };
}

const refusal = (line: string) => ({ ok: false, stderr: [`${line}\n`] });

describe("the lane record from the host", () => {
  it("holds the live handoff file, the state file time, the pulls and the writers, and the schema accepts it", async () => {
    const { checkSnapshot } = await vi.importActual<{
      checkSnapshot: (schema: unknown, text: string) => unknown[];
    }>("../../../../apps/undercurrent/schema/check.mjs");
    const schema = readFileSync(
      resolve(
        import.meta.dirname,
        "../../../../apps/undercurrent/schema/lane-record.schema.json",
      ),
      "utf8",
    );

    const outcome = await reading().run();

    const record = outcome.ok ? outcome.record : undefined;
    expect(record).toMatchObject({
      goal: "An invented goal",
      now: "An invented step",
      lastActivityAt: "2026-03-04T09:59:00.000Z",
      pulls: [{ title: PULL.title, checks: "none" }],
      writers: [{ name: "writer-one", state: "working" }],
    });
    expect(checkSnapshot(JSON.parse(schema), JSON.stringify(record))).toEqual(
      [],
    );
  });

  it.each([STATE, HANDOFF])("refuses when %s is missing", async (path) => {
    const outcome = await reading({ files: { [path]: undefined } }).run();

    expect(outcome).toEqual(
      refusal(
        `There is no file ${path}. Pass --lanes-dir with the folder that holds undercurrent-lead.state and handoff/undercurrent-lead.md.`,
      ),
    );
  });

  it("refuses a section it cannot read, and names the file", async () => {
    const outcome = await reading({ handoff: section("Nwo: typo") }).run();

    expect(outcome.ok ? "" : outcome.stderr[0]).toMatch(
      `Line 3 of ${HANDOFF} is not a Cockpit line.`,
    );
  });

  it.each([
    [
      { graphqlCode: 1 },
      "The GitHub pull query failed: API rate limit exceeded. Run the command again after you fix that cause. If gh says that it is not signed in, run `gh auth status`.",
    ],
    [
      { terminalError: { message: "hc is not installed" } },
      "hc could not list the terminals: hc is not installed. Run `hc ls`, then run the command again.",
    ],
  ])("stops when a source fails: %j", async (fake, line) => {
    expect(await reading(fake).run()).toEqual(refusal(line));
  });
});

describe("a terminal that a Writer line names", () => {
  it("counts a writer a line names, with the start time of its terminal when no session record is its own", async () => {
    const handoff = section("Now: An invented step", "Writer far");

    const outcome = await reading({ handoff }).run();

    expect(outcome.ok ? outcome.record.writers : []).toMatchObject([
      { name: "writer-one", startedAt: NOW },
      { name: "far", startedAt: NOW },
    ]);
  });

  it("stops when hc cannot read a terminal that a line names, and does not print the name", async () => {
    const handoff = section("Now: An invented step", "Writer far");

    const outcome = await reading({ handoff, getError: "unavailable" }).run();

    expect(outcome).toEqual(
      refusal(
        "hc could not read a terminal that a `Writer` line names: no answer. Run `hc ls`, then run the command again.",
      ),
    );
  });

  it("builds the record without a named terminal that is gone at the time of its read", async () => {
    const handoff = section("Now: An invented step", "Writer far");

    const outcome = await reading({ handoff, getError: "not-found" }).run();

    expect(outcome.ok ? outcome.record.writers : []).toMatchObject([
      { name: "writer-one" },
    ]);
    expect(outcome.ok && outcome.record.writers).toHaveLength(1);
  });
});

const UNCLEAN =
  "The lane record is not clean. Nothing is posted. Fix the source of each field, a line under `## Cockpit` or a terminal name. Remove a token, an owner name, an email address or a file path, and reword a word that starts with / or a web address outside https://github.com/corekraft/. Then run the command again:\n";

describe("the checks before a lane record leaves the host", () => {
  it.each([
    "read /srv/invented/notes",
    "read ~/invented",
    "read tools/invented/src",
    "read notes/invented.md",
    "mail someone@example.test",
    `${"a ".repeat(60)}/srv/invented`,
    "read [/invented-notes]",
    "read </invented-notes>",
    "read first,/invented-notes",
    "/invented-notes",
    "read https://example.test/invented",
    "read https://github.com.example.test",
    "read https://github.com/other/invented",
    "read https://github.com/corekraft",
    "read https://github.com/corekraft,/invented-notes",
  ])("refuses %j and names the field and the rule", async (text) => {
    const outcome = await reading({ handoff: section(`Now: ${text}`) }).run();

    expect(outcome).toEqual(refusal(`${UNCLEAN}$.now: path or address rule`));
  });

  it("refuses when the owner-name and token check fails and names no field", async () => {
    const outcome = await reading({ redaction: "node: not found" }).run();

    expect(outcome).toEqual(
      refusal(
        "check-factory-redaction.mjs exited 1 and named no field, so nothing is posted. Run `node apps/undercurrent/schema/check-factory-redaction.mjs --host-rules <record-file>` in this checkout to see why.",
      ),
    );
  });

  it("gives each run its own check files, so that two runs in one checkout share none", async () => {
    const lane = reading();

    await Promise.all([lane.run(), lane.run()]);

    expect(lane.checked).toHaveLength(4);
    expect(new Set(lane.checked).size).toBe(4);
  });

  it("refuses with the pointers of the schema check", async () => {
    const outcome = await reading({ schema: "Fix these:\n$.asks\n" }).run();

    expect(outcome).toEqual({ ok: false, stderr: ["Fix these:\n$.asks\n"] });
  });
});

describe("the texts of a lane at the owner-name and token check", () => {
  it.each<[string, Fake]>([
    ["$.goal", { handoff: `## Cockpit\nGoal: ${OWNER}\nNow: A step` }],
    ["$.now", { handoff: section(`Now: use ${TOKEN}`) }],
    [
      "$.blockers[0].text",
      { handoff: section("Now: A step", `Blocker: wait for ${OWNER}`) },
    ],
    [
      "$.asks[0].text",
      { handoff: section("Now: A step", `Ask owner-main: use ${TOKEN}`) },
    ],
    [
      "$.asks[0].to",
      { handoff: section("Now: A step", `Ask ${OWNER}: an invented ask`) },
    ],
    [
      "$.pulls[0].waitingOn",
      { handoff: section("Now: A step", `Pull #11 waits on ${OWNER}`) },
    ],
  ])(
    "refuses an owner name or a token in %s, and leaves no scratch file",
    async (field, fake) => {
      const lane = reading(fake);

      expect(await lane.run()).toEqual(
        refusal(`${UNCLEAN}${field}: owner name or secret rule`),
      );
      expect([...lane.files.keys()]).toEqual([STATE, STALE, HANDOFF]);
    },
  );
});

describe("the rules that refuse a free text", () => {
  it("names the field and the rule of each refused text, and never the text", async () => {
    const input = {
      fs: { writeFile: async () => {}, remove: async () => {} },
      runner: {
        run: async () => ({ code: 1, stdout: "", stderr: "$.owner[1].text\n" }),
      },
      root: "/repo",
    };
    const texts: [string, string][] = [
      ["$.first", "read /srv/invented/notes"],
      ["$.second", "an invented secret shape"],
      ["$.third", "clean"],
    ];

    expect(await unsafeTextsOf(input, texts, "texts.json")).toEqual([
      { pointer: "$.first", rule: "path or address" },
      { pointer: "$.second", rule: "owner name or secret" },
    ]);
  });
});

describe("a command of the lane record that does not answer", () => {
  it("has 60 seconds for the pull query", async () => {
    const reader = reading();

    await reader.run();

    expect(reader.limits[0]).toBe(60_000);
  });

  it.each([
    [
      "api" as const,
      "gh did not answer in 60 seconds, so the pull requests of the lane are not read. Run `gh auth status`, then run the command again.",
    ],
  ])("is named with its fix: %s", async (silent, line) => {
    expect(await reading({ silent }).run()).toEqual(refusal(line));
  });
});
