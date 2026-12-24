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

interface Fake {
  files?: Record<string, string | undefined>;
  handoff?: string;
  redaction?: string;
  schema?: string;
  graphqlCode?: number;
  terminalError?: { message: string; hint?: string };
  getError?: "not-found" | "unavailable";
  silent?: "api" | "check-cli.mjs" | "check-factory-redaction.mjs";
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
        const asked = args[0] === "api" ? "api" : args[0]!.split("/").at(-1);
        if (fake.silent === asked) {
          return { code: 124, stdout: "", stderr: "timed out" };
        }
        if (args[0] === "api") {
          const open = { nodes: [PULL] };
          const data = { repository: { open, merged: { nodes: [] } } };
          const stdout = JSON.stringify({ data });
          return {
            code: fake.graphqlCode ?? 0,
            stdout,
            stderr: "API rate limit exceeded\n",
          };
        }
        checked.push(args.at(-1)!);
        return answer(
          args[0]?.endsWith("check-cli.mjs") ? fake.schema : fake.redaction,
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
  "The lane record is not clean. Nothing is posted. Fix the source of each field, a line under `## Cockpit`, a pull title or a terminal name:\n";

describe("the checks before a lane record leaves the host", () => {
  it.each([
    "read /srv/invented/notes",
    "read ~/invented",
    "read tools/invented/src",
    "read notes/invented.md",
    "mail someone@example.test",
    `${"a ".repeat(60)}/srv/invented`,
  ])("refuses %j and names only the field", async (text) => {
    const outcome = await reading({ handoff: section(`Now: ${text}`) }).run();

    expect(outcome).toEqual(refusal(`${UNCLEAN}$.now`));
  });

  it("refuses the fields the owner-name and token check names, and leaves no scratch file", async () => {
    const lane = reading({ redaction: "Refused:\n$.owner[2].text\n" });

    expect(await lane.run()).toEqual(refusal(`${UNCLEAN}$.pulls[0].title`));
    expect([...lane.files.keys()]).toEqual([STATE, STALE, HANDOFF]);
  });

  it("refuses when the owner-name and token check fails and names no field", async () => {
    const outcome = await reading({ redaction: "node: not found" }).run();

    expect(outcome).toEqual({
      ok: false,
      stderr: [
        expect.stringMatching(
          /^check-factory-redaction\.mjs exited 1 and named no field, so nothing is posted\. /,
        ),
      ],
    });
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
  it("has 60 seconds, for the pull query and for each check", async () => {
    const reader = reading();

    await reader.run();

    expect(reader.limits).toEqual([60_000, 60_000, 60_000]);
  });

  it("is named with its fix when it is the pull query", async () => {
    expect(await reading({ silent: "api" }).run()).toEqual(
      refusal(
        "gh did not answer in 60 seconds, so the pull requests of the lane are not read. Run `gh auth status`, then run the command again.",
      ),
    );
  });

  const REDACTION = "check-factory-redaction.mjs";
  const silentIn = (script: string) =>
    `node apps/undercurrent/schema/${script} did not answer in 60 seconds`;

  it.each([
    [REDACTION, { silent: REDACTION }, silentIn(REDACTION)],
    ["check-cli.mjs", { silent: "check-cli.mjs" }, silentIn("check-cli.mjs")],
    [
      REDACTION,
      { redaction: "node: not found" },
      `${REDACTION} exited 1 and named no field`,
    ],
    [
      "check-cli.mjs",
      { schema: "node: not found" },
      "check-cli.mjs exited 1 and named no field",
    ],
  ] as const)(
    "keeps the file it checked and names the whole command: %s",
    async (script, fake, cause) => {
      const reader = reading(fake);

      const outcome = await reader.run();

      const [kept] = [...reader.files.keys()].filter((path) =>
        path.startsWith("/repo/.kore/cockpit/"),
      );
      const said = outcome.ok ? "" : outcome.stderr.join("");
      expect(said).toContain(
        `${cause}, so nothing is posted. The file it checked is kept. Run \`node /repo/apps/undercurrent/schema/${script} `,
      );
      expect(said).toContain(
        `${kept}\` to see why, delete ${kept}, then run the command again.`,
      );
    },
  );
});
