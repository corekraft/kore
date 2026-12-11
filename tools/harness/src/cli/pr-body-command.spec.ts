import { beforeEach, expect, it, vi } from "vitest";
import type { CommandContext } from "../runtime/index.js";
import { splitSummary } from "../evidence/index.js";
import { authorMarker, parseDeclaration, readAuthor } from "../judge/index.js";
import { signedBody, withoutSender } from "../sender/index.js";
import { failed, prNumber, repoOf } from "./judge-shared.js";
import { readPrBody } from "./pr-open-body.js";
import { prBodyRun } from "./pr-body-command.js";

vi.mock("../evidence/index.js", () => ({ splitSummary: vi.fn() }));
vi.mock("../judge/index.js", () => ({
  JudgeError: class JudgeFault extends Error {},
  readAuthor: vi.fn(),
  authorMarker: vi.fn(),
  parseDeclaration: vi.fn(),
}));
vi.mock("../sender/index.js", () => ({
  signedBody: vi.fn(),
  withoutSender: vi.fn(),
}));
vi.mock("./judge-shared.js", () => ({
  failed: vi.fn(),
  prNumber: vi.fn(),
  repoOf: vi.fn(),
}));
vi.mock("./pr-open-body.js", () => ({ readPrBody: vi.fn() }));

const ENV = { KORE_ROLE: "writer", KORE_AGENT: "fix-x" };
const SUMMARY = "Rewritten summary.";
const REST =
  "## Evidence\nHead: `abc`\n\n### Run\n\nRefs #2877\nSafety pattern: no-behaviour-change\n";
const OPENED = `sender: writer fix-x (pr open)\nOld summary.\n\n${REST}`;
const DECLARED = {
  ok: true as const,
  pattern: "no-behaviour-change" as const,
  idea: undefined,
  expandStep: undefined,
};
const EDIT_ARGS = [
  "pr",
  "edit",
  "2877",
  "--repo",
  "corekraft/kore",
  "--body-file",
  "-",
];

const refusal = (fragment: string) =>
  expect.objectContaining({
    message: expect.stringContaining(fragment) as unknown,
  });

const viewOf = (state: string) => ({
  code: 0,
  stdout: JSON.stringify({ body: OPENED, state }),
  stderr: "",
});

function fixture(options: Record<string, string | boolean>) {
  const run = vi.fn<(...args: unknown[]) => Promise<unknown>>();
  run.mockResolvedValueOnce(viewOf("OPEN"));
  run.mockResolvedValueOnce({ code: 0, stdout: "", stderr: "" });
  const stdout = vi.fn();
  const context = {
    json: false,
    options,
    operand: "2877",
    deps: {
      runner: { run },
      root: () => Promise.resolve("/repo"),
      fs: { readFile: vi.fn() },
      cwd: "/work",
      env: ENV,
      stdout,
      stderr: vi.fn(),
    },
  } as unknown as CommandContext;
  return { context, run, stdout };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(prNumber).mockReturnValue(2877);
  vi.mocked(repoOf).mockResolvedValue("corekraft/kore");
  vi.mocked(readPrBody).mockResolvedValue(SUMMARY);
  vi.mocked(withoutSender).mockImplementation((body) =>
    body.replace(/^sender: [^\n]*\n/, ""),
  );
  vi.mocked(splitSummary).mockReturnValue({
    summary: "Old summary.\n",
    rest: REST,
  });
  vi.mocked(readAuthor).mockReturnValue(undefined);
  vi.mocked(parseDeclaration).mockReturnValue(DECLARED);
  vi.mocked(signedBody).mockImplementation((_env, command, body) => ({
    body: `sender: writer fix-x (${command})\n${body}`,
  }));
});

it("replaces the summary, signs it as a pr body sender, and keeps the declaration and Evidence section", async () => {
  const { context, run } = fixture({ body: SUMMARY });

  expect(await prBodyRun(context)).toBe(0);

  expect(signedBody).toHaveBeenCalledWith(
    ENV,
    "pr body",
    `${SUMMARY}\n\n${REST}`,
  );
  expect(run).toHaveBeenLastCalledWith(
    "gh",
    EDIT_ARGS,
    expect.objectContaining({
      input: `sender: writer fix-x (pr body)\n${SUMMARY}\n\n${REST}`,
    }),
  );
});

it("keeps the author marker of the change above the new summary", async () => {
  const marker = "<!-- loop-change-author session=a model=b -->";
  vi.mocked(readAuthor).mockReturnValue({ session: "a", model: "b" });
  vi.mocked(authorMarker).mockReturnValue(marker);
  const { context } = fixture({ body: SUMMARY });

  await prBodyRun(context);

  expect(signedBody).toHaveBeenCalledWith(
    ENV,
    "pr body",
    `${marker}\n${SUMMARY}\n\n${REST}`,
  );
});

it("prints the rewrite as JSON when --json is given", async () => {
  const { context, stdout } = fixture({ body: SUMMARY });
  const jsonContext = { ...context, json: true } as CommandContext;

  expect(await prBodyRun(jsonContext)).toBe(0);

  expect(stdout).toHaveBeenCalledWith(
    `${JSON.stringify({ pr: 2877, rewritten: true })}\n`,
  );
});

it("reads the summary from --body-file, naming this command in its errors", async () => {
  const { context } = fixture({ "body-file": "summary.md" });

  await prBodyRun(context);

  expect(readPrBody).toHaveBeenCalledWith(
    { inline: undefined, file: "summary.md" },
    { fs: context.deps.fs, cwd: "/work" },
    "`harness pr body`",
  );
});

it("refuses a PR that is not open and edits nothing", async () => {
  const { context, run } = fixture({ body: SUMMARY });
  run.mockReset();
  run.mockResolvedValueOnce(viewOf("MERGED"));

  await prBodyRun(context);

  expect(failed).toHaveBeenCalledWith(context, refusal("harness pr open"));
  expect(run).toHaveBeenCalledTimes(1);
});

it("refuses a missing summary, naming both flags, and edits nothing", async () => {
  vi.mocked(readPrBody).mockResolvedValue("");
  const { context, run } = fixture({});

  await prBodyRun(context);

  expect(failed).toHaveBeenCalledWith(context, refusal("--body-file"));
  expect(run).toHaveBeenCalledTimes(0);
});

it("refuses a body with no Safety pattern line and edits nothing", async () => {
  vi.mocked(splitSummary).mockReturnValue({
    error: "The PR body has no Safety pattern line.",
  });
  const { context, run } = fixture({ body: SUMMARY });

  await prBodyRun(context);

  expect(failed).toHaveBeenCalledWith(context, refusal("Safety pattern"));
  expect(run).toHaveBeenCalledTimes(1);
});

it("refuses a summary that would leave the body with a declaration the precheck cannot read, and edits nothing", async () => {
  vi.mocked(parseDeclaration)
    .mockReturnValueOnce(DECLARED)
    .mockReturnValueOnce({
      ok: false,
      reason: "The PR declares 2 safety patterns; declare exactly one.",
    });
  const { context, run } = fixture({ body: SUMMARY });

  await prBodyRun(context);

  expect(failed).toHaveBeenCalledWith(
    context,
    refusal("declares 2 safety patterns"),
  );
  expect(run).toHaveBeenCalledTimes(1);
});

it("refuses a summary that would change the declaration the precheck reads, and edits nothing", async () => {
  vi.mocked(parseDeclaration)
    .mockReturnValueOnce(DECLARED)
    .mockReturnValueOnce({ ...DECLARED, idea: "0042" });
  const { context, run } = fixture({ body: SUMMARY });

  await prBodyRun(context);

  expect(failed).toHaveBeenCalledWith(context, refusal("Idea"));
  expect(run).toHaveBeenCalledTimes(1);
});

it("refuses a summary that carries guardrail approval and edits nothing", async () => {
  vi.mocked(signedBody).mockReturnValue({ error: "approval refused" });
  const { context, run } = fixture({ body: SUMMARY });

  await prBodyRun(context);

  expect(failed).toHaveBeenCalledWith(context, refusal("approval refused"));
  expect(run).toHaveBeenCalledTimes(1);
});

it("reports a failed gh pr edit and names the rerun", async () => {
  const { context, run } = fixture({ body: SUMMARY });
  run.mockReset();
  run.mockResolvedValueOnce(viewOf("OPEN"));
  run.mockResolvedValueOnce({ code: 1, stdout: "", stderr: "no auth" });

  await prBodyRun(context);

  expect(failed).toHaveBeenCalledWith(
    context,
    refusal("rerun harness pr body"),
  );
});
