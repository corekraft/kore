import { describe, expect, it, vi } from "vitest";
import { trustedBodiesPort } from "../src/cli/index.js";
import {
  applyAnswer,
  type AnswerReject,
  type AnswerTarget,
} from "../src/decision/index.js";

type Runner = Parameters<typeof applyAnswer>[0];
type Context = Parameters<typeof trustedBodiesPort>[0];

const REPO = "corekraft/kore";
const CWD = "/work/issue-2300";
const TRUST = { owner: "corekraft-owner" };
const NOTICE = `sender: the main session (decision answer)\nRejected: #2300 (Which store holds the backups?) closed as not planned, so this issue is affected, not unblocked. It is sent to triage so the researcher re-plans it.`;

const REJECT: AnswerReject = {
  outcome: "reject",
  issue: 2300,
  comment: undefined,
  dependents: [2301],
  direct: [2301],
  notice: NOTICE,
};

function row(id: number, body: string, user: unknown) {
  return { id, body, created_at: "2026-12-05T00:00:00Z", html_url: "", user };
}

function ok(stdout: string) {
  return { code: 0, stdout, stderr: "" };
}

function fakeRunner(pages: unknown, labels: readonly string[] = []) {
  const run = vi.fn(async (_command: string, args: readonly string[]) => {
    if (args[0] === "api") {
      return ok(JSON.stringify(pages));
    }
    if (args[0] === "issue" && args[1] === "view") {
      return ok(JSON.stringify({ labels: labels.map((name) => ({ name })) }));
    }
    return ok("");
  });
  const runner: Runner = { run };
  return { run, runner };
}

function trustedTargetOf(runner: Runner): AnswerTarget {
  const context = { deps: { runner } } as unknown as Context;
  const trustedBodies = trustedBodiesPort(context, REPO, TRUST);
  return trustedBodies === undefined
    ? { repo: REPO, cwd: CWD }
    : { repo: REPO, cwd: CWD, trustedBodies };
}

type Calls = readonly (readonly [string, readonly string[]])[];

function noticesPosted(calls: Calls) {
  return calls.filter(
    ([, args]) =>
      args[0] === "issue" && args[1] === "comment" && args[2] === "2301",
  );
}

function closes(calls: Calls) {
  return calls.filter(([, args]) => args[0] === "issue" && args[1] === "close");
}

describe("decision answer's reject, with marker-known-authors on, reads a dependent's notice only from known accounts", () => {
  it("a notice from an outsider does not stop the real notice: it is posted and the reject closes", async () => {
    const pages = [[row(1, NOTICE, { login: "outsider", type: "User" })]];
    const { run, runner } = fakeRunner(pages, ["needs-triage"]);
    const target = trustedTargetOf(runner);

    const result = await applyAnswer(runner, target, REJECT);

    expect(result).toEqual({ ok: true, commentUrl: undefined });
    expect(noticesPosted(run.mock.calls)).toHaveLength(1);
    expect(closes(run.mock.calls)).toHaveLength(1);
  });

  it("a notice from a kore app account stops a second notice, and the reject still closes", async () => {
    const pages = [
      [row(1, NOTICE, { login: "kore-writer[bot]", type: "Bot" })],
    ];
    const { run, runner } = fakeRunner(pages, ["needs-triage"]);
    const target = trustedTargetOf(runner);

    const result = await applyAnswer(runner, target, REJECT);

    expect(result).toEqual({ ok: true, commentUrl: undefined });
    expect(noticesPosted(run.mock.calls)).toHaveLength(0);
    expect(closes(run.mock.calls)).toHaveLength(1);
  });

  it("a fetch whose comments carry no author field refuses, and closes nothing", async () => {
    const pages = [[{ id: 1, body: NOTICE }]];
    const { run, runner } = fakeRunner(pages, ["needs-triage"]);
    const target = trustedTargetOf(runner);

    const result = await applyAnswer(runner, target, REJECT);

    expect(result).toMatchObject({ ok: false });
    expect(closes(run.mock.calls)).toHaveLength(0);
  });

  it("with the flag off, the issue view's comments decide, so an outsider's notice stops the notice", async () => {
    const run = vi.fn(async (_command: string, args: readonly string[]) => {
      if (args[0] === "issue" && args[1] === "view") {
        return ok(
          JSON.stringify({
            comments: [{ body: NOTICE }],
            labels: [{ name: "needs-triage" }],
          }),
        );
      }
      return ok("");
    });
    const runner: Runner = { run };

    const result = await applyAnswer(runner, { repo: REPO, cwd: CWD }, REJECT);

    expect(result).toEqual({ ok: true, commentUrl: undefined });
    expect(noticesPosted(run.mock.calls)).toHaveLength(0);
  });
});
