import { vi } from "vitest";
import { lanePublishOf, type LanePublishInput } from "./lane-publish.js";

export const NOW = "2026-03-04T10:00:00.000Z";

export const HANDOFF = [
  "# invented handoff",
  "owner-inbox: an invented inbox line that stays on the host",
  "",
  "## Cockpit",
  "Goal: Show invented progress",
  "- Now: Review of the invented change",
  "Blocker since 2026-03-04T07:30:00Z: the invented gate is shut",
  "Ask lane-b: read the invented plan",
  "Pull #12 waits on lane-b",
  "",
  "## Notes",
  "see /srv/invented/notes",
].join("\n");

const pull = (number: number, headRefName: string, more = {}) => ({
  number,
  title: `feat: invented change ${number}`,
  url: `https://github.com/corekraft/kore/pull/${number}`,
  headRefName,
  isCrossRepository: false,
  commits: { nodes: [{ commit: { statusCheckRollup: { state: "SUCCESS" } } }] },
  ...more,
});

const PULLS = {
  data: {
    repository: {
      open: {
        nodes: [
          pull(11, "writer-one", { commits: { nodes: [] } }),
          pull(12, "someone-else"),
          pull(13, "someone-else"),
          pull(14, "writer-one", { isCrossRepository: true }),
        ],
      },
      merged: { nodes: [{ headRefName: "writer-two" }] },
    },
  },
};

const TERMINALS = [
  { id: "t1", name: "undercurrent-lead", state: "live" },
  { id: "t2", name: "writer-one", parent: "t1", state: "live" },
  {
    id: "t3",
    name: "writer-two",
    parent: "t1",
    state: "finished",
    exitCode: 0,
  },
  { id: "t4", name: "a-shell", parent: "t1", state: "live" },
  { id: "t5", name: "writer-far", parent: "t9", state: "live" },
];

const session = (terminal: string, createdAt: string) => ({
  role: "writer",
  terminal,
  createdAt,
});

const SESSIONS: Record<string, ReturnType<typeof session>> = {
  "writer-one": session("t2", "2026-03-04T09:00:00.000Z"),
  "writer-two": session("t3", "2026-03-04T08:00:00.000Z"),
  "writer-far": session("t5", "2026-03-04T08:00:00.000Z"),
};

interface Fake {
  handoff?: string;
  dryRun?: boolean;
  stamp?: string;
  redaction?: string;
  schema?: string;
  graphql?: { code: number; stdout: string };
}

export function publish(fake: Fake = {}) {
  const files = new Map<string, string>([
    ["/lanes/undercurrent-lead.state", "owner-inbox: an invented line"],
    ["/lanes/undercurrent-lead.handoff.md", fake.handoff ?? HANDOFF],
    ...(fake.stamp === undefined
      ? []
      : [["/main/.kore/cockpit/lane-posted-at", fake.stamp] as const]),
  ]);
  const calls: string[][] = [];
  const answer = (stderr?: string) =>
    stderr === undefined
      ? { code: 0, stdout: "", stderr: "" }
      : { code: 1, stdout: "", stderr };
  const sleep = vi.fn(() => Promise.resolve());
  const input: LanePublishInput = {
    fs: {
      readFile: async (path) => files.get(path)!,
      writeFile: async (path, content) => void files.set(path, content),
      remove: async (path) => void files.delete(path),
      exists: async (path) => files.has(path),
      mtimeMs: async (path) =>
        Date.parse(
          path.endsWith(".state")
            ? "2026-03-04T09:59:00Z"
            : "2026-03-01T00:00:00Z",
        ),
    },
    runner: {
      run: async (command, args) => {
        calls.push([command, ...args]);
        if (args[0] === "api") {
          const graphql = fake.graphql ?? {
            code: 0,
            stdout: JSON.stringify(PULLS),
          };
          return { ...graphql, stderr: "" };
        }
        if (args[0]?.endsWith("check-factory-redaction.mjs")) {
          return answer(fake.redaction);
        }
        if (args[0]?.endsWith("check-cli.mjs")) {
          return answer(fake.schema);
        }
        return answer();
      },
    },
    clock: { now: () => new Date(NOW), sleep },
    terminals: { list: async () => TERMINALS as never },
    sessionOf: async (name) => SESSIONS[name],
    root: "/repo",
    stateRoot: "/main",
    lanesDir: "/lanes",
    dryRun: fake.dryRun ?? true,
  };
  const dispatches = () => calls.filter((call) => call[1] === "workflow");
  return { run: () => lanePublishOf(input), files, calls, dispatches, sleep };
}

export const RECORD = {
  schemaVersion: 1,
  observedAt: NOW,
  name: "undercurrent",
  goal: "Show invented progress",
  now: "Review of the invented change",
  lastActivityAt: "2026-03-04T09:59:00.000Z",
  blockers: [{ text: "the invented gate is shut", sinceHours: 2 }],
  asks: [{ text: "read the invented plan", to: "lane-b" }],
  pulls: [
    {
      title: "feat: invented change 12",
      url: "https://github.com/corekraft/kore/pull/12",
      checks: "passing",
      waitingOn: "lane-b",
    },
    {
      title: "feat: invented change 11",
      url: "https://github.com/corekraft/kore/pull/11",
      checks: "none",
      waitingOn: null,
    },
  ],
  writers: [
    {
      name: "writer-one",
      runtime: "host",
      state: "working",
      startedAt: "2026-03-04T09:00:00.000Z",
      startMs: null,
      memoryMb: null,
      outcome: "none",
    },
    {
      name: "writer-two",
      runtime: "host",
      state: "done",
      startedAt: "2026-03-04T08:00:00.000Z",
      startMs: null,
      memoryMb: null,
      outcome: "merged",
    },
  ],
  bench: [],
};
