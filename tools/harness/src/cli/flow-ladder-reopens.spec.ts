// The reads behind flow ladder's reopens: the ledger's reopens of listed issues and first closes are read through the ledger reader, with the listed numbers. Every unit it calls is mocked here (ADR 0098); the runner is faked, so only the calls it would make reach the spec.
import { beforeEach, expect, it, vi } from "vitest";
import type { Capability } from "../kb/index.js";
import type { CommandContext, Runner, RunResult } from "../runtime/index.js";
import { readDomainDocuments } from "../kb/index.js";
import { contextWith } from "./command-support.js";
import { verificationProofs } from "./flow-constraint-proofs.js";
import { readLadder } from "./flow-ladder-facts.js";
import { closesOf, reopensOf } from "./ladder-reads.js";
import { openLedger } from "./ledger-commands.js";

vi.mock("../kb/index.js", () => ({ readDomainDocuments: vi.fn() }));
vi.mock("./ledger-commands.js", () => ({ openLedger: vi.fn() }));
vi.mock("./flow-constraint-proofs.js", () => ({ verificationProofs: vi.fn() }));
vi.mock("./ladder-reads.js", () => ({
  reopensOf: vi.fn(),
  closesOf: vi.fn(),
}));

const ROOT = "/repo";
const REPO = "corekraft/kore";
const DOCUMENT = "docs/domains/knowledge/CAPABILITIES.md";
const DECISION = 2343;
const REOPENED_AT = new Date("2026-12-03T09:00:00.000Z");
const CLOSED_AT = new Date("2026-12-01T10:00:00.000Z");

/** A successful gh or git call, with this stdout. */
const ok = (stdout: string): RunResult => ({ code: 0, stdout, stderr: "" });

/** A runner that answers each call by its command and arguments; any other call fails the spec loudly. */
function runnerWith(answers: Record<string, RunResult>): Runner {
  return {
    run: vi.fn((command: string, args: readonly string[]) => {
      const key = `${command} ${args.join(" ")}`;
      return Promise.resolve(
        answers[key] ?? { code: 1, stdout: "", stderr: `unexpected ${key}` },
      );
    }),
  } as unknown as Runner;
}

/** The gh and git answers of a repository whose one listed item, #2343, is an open decision. */
const GITHUB = {
  "git ls-files -z": ok(`${DOCUMENT}\0`),
  "gh repo view --json nameWithOwner": ok(
    JSON.stringify({ nameWithOwner: REPO }),
  ),
  [`gh api --method GET repos/${REPO}/issues/${DECISION}`]: ok(
    JSON.stringify({ labels: [{ name: "shape:decision" }], state: "open" }),
  ),
};

const capability = (): Capability => ({
  file: DOCUMENT,
  domain: "knowledge",
  id: "kb-check",
  title: "Knowledge health check",
  status: "built",
  flag: { kind: "flag", name: "kb.health" },
  products: ["kore-local"],
  items: [DECISION],
  line: 1,
  decidedBy: [],
  environments: new Map(),
});

/** A command context with the root, the file system and the runner the reads use. */
function contextOf(runner: Runner) {
  return contextWith({
    root: vi.fn().mockResolvedValue(ROOT),
    runner,
    fs: { readFile: vi.fn() },
  }) as CommandContext;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(readDomainDocuments).mockReturnValue({
    charters: [],
    capabilities: [capability()],
    problems: [],
  });
  vi.mocked(openLedger).mockResolvedValue({
    ledger: { list: vi.fn().mockResolvedValue({ events: [{}], skipped: 0 }) },
  } as unknown as Awaited<ReturnType<typeof openLedger>>);
  vi.mocked(verificationProofs).mockResolvedValue([]);
  vi.mocked(reopensOf).mockReturnValue([{ number: DECISION, at: REOPENED_AT }]);
  vi.mocked(closesOf).mockReturnValue(new Map([[DECISION, CLOSED_AT]]));
});

it("reads the ledger's reopens and first closes of the listed items through the ledger reader, and returns them", async () => {
  const events = [{ kind: "issue.reopened" }];
  vi.mocked(openLedger).mockResolvedValue({
    ledger: { list: vi.fn().mockResolvedValue({ events, skipped: 0 }) },
  } as unknown as Awaited<ReturnType<typeof openLedger>>);

  const read = await readLadder(contextOf(runnerWith(GITHUB)));

  expect(reopensOf).toHaveBeenCalledWith(events, new Set([DECISION]));
  expect(closesOf).toHaveBeenCalledWith(events, new Set([DECISION]));
  expect(read).toMatchObject({
    reopens: [{ number: DECISION, at: REOPENED_AT }],
    closes: new Map([[DECISION, CLOSED_AT]]),
  });
});
