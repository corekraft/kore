import type { FileSystem, Runner } from "../runtime/index.js";
import { signedBody } from "../sender/index.js";
import type { WorkPiece } from "./judgment-check.js";
import { readReport, reportPath } from "../session/index.js";
import { HarnessCli, HarnessCliError, type PaneEnds } from "./harness-cli.js";
import { TickPlanStore, type StoredPlan } from "./tick-plan-store.js";
import type { IdeaPane, PaneState } from "./tick.js";
import { ticketFlagOn } from "./tick-ticket-flag.js";

const HARNESS = "skills/bin/harness.mjs";

const STILL_WORKING = "is still working";

const VERDICT = /principles-review:[^\n]*\(head ([0-9a-f]{7,40})\)/gi;

const NEEDS_INFO = "needs-info";

export const TICK_ENV = { KORE_ROLE: "tick", KORE_AGENT: "orchestrator-tick" };
export const TICK_COMMAND = "orchestrate tick";

function checksState(stdout: string): string | undefined {
  try {
    const state = (JSON.parse(stdout) as { state?: unknown }).state;
    return typeof state === "string" ? state : undefined;
  } catch {
    return undefined;
  }
}

export interface TickCliPaths {
  sessions: string;
  plans: string;
  checkout: string;
}

export class TickCli extends HarnessCli {
  private readonly sessions: string;
  private readonly plans: string;
  private readonly checkout: string;

  constructor(
    runner: Runner,
    private readonly repo: string,
    fs: FileSystem,
    paths: TickCliPaths,
    ends: PaneEnds,
  ) {
    super(runner, repo, fs, ends);
    this.sessions = paths.sessions;
    this.plans = paths.plans;
    this.checkout = paths.checkout;
  }

  async reportOf(
    name: string,
  ): Promise<{ summary: string; plan?: string } | undefined> {
    const report = await readReport(this.fs, reportPath(this.checkout, name));
    if (report === undefined) {
      return undefined;
    }
    return {
      summary: report.summary,
      ...(report.plan === undefined ? {} : { plan: report.plan }),
    };
  }

  async loopProofReport(
    name: string,
  ): Promise<{ summary: string } | undefined> {
    const record = JSON.parse(
      await this.fs.readFile(`${this.sessions}/${name}.json`),
    ) as { worktree?: { path: string } };
    const cwd = record.worktree?.path ?? this.checkout;
    return readReport(this.fs, reportPath(cwd, name));
  }

  async commentIssue(issue: number, body: string): Promise<string | undefined> {
    const done = await this.runner.run(
      "gh",
      ["issue", "comment", String(issue), "--body", body],
      { cwd: this.repo },
    );
    return done.code === 0
      ? undefined
      : done.stderr.trim() || `gh exited ${done.code}`;
  }

  async mergeState(pr: number): Promise<string> {
    const read = (await this.view(pr, "mergeStateStatus")) as {
      mergeStateStatus: string;
    };
    return read.mergeStateStatus;
  }

  async ciGreen(pr: number): Promise<boolean> {
    const done = await this.runner.run(
      "node",
      [HARNESS, "pr", "checks", String(pr), "--json"],
      { cwd: this.repo },
    );
    const state = checksState(done.stdout);
    if (state === undefined) {
      this.check(`harness pr checks ${pr}`, { ...done, code: done.code || 1 });
      throw new HarnessCliError(
        `harness pr checks ${pr} printed no state. Check \`gh auth status\`, then rerun orchestrate tick.`,
      );
    }
    return state === "green";
  }

  async mainHead(): Promise<string> {
    const done = await this.runner.run(
      "gh",
      ["api", "repos/{owner}/{repo}/commits/main", "--jq", ".sha"],
      { cwd: this.repo },
    );
    this.check("gh api repos/{owner}/{repo}/commits/main", done);
    const sha = done.stdout.trim();
    if (sha === "") {
      throw new HarnessCliError(
        "gh api printed no head for origin/main. Check `gh auth status`, then rerun orchestrate tick.",
      );
    }
    return sha;
  }

  async sendToWriter(
    writer: string,
    message: string,
    base: Readonly<Record<string, string>> = {},
  ): Promise<string | undefined> {
    const done = await this.runner.run(
      "node",
      [HARNESS, "session", "send", writer, "--message", message],
      { cwd: this.repo, env: { ...base, ...TICK_ENV } },
    );
    if (done.code === 0) {
      return undefined;
    }
    const reason =
      done.stderr.trim() || done.stdout.trim() || `exit ${done.code}`;
    return `Could not send to ${writer}: ${reason}. Nothing was recorded, so the next pass tries again.`;
  }

  workPlan(idea: string): Promise<StoredPlan | undefined> {
    return new TickPlanStore(this.fs, this.plans).read(idea);
  }

  async persistPlan(
    idea: string,
    issue: number,
    work: readonly WorkPiece[],
  ): Promise<void> {
    const done = await this.runner.run(
      "node",
      [
        HARNESS,
        "orchestrate",
        "plan",
        "--idea",
        idea,
        "--issue",
        String(issue),
        "--json",
      ],
      { cwd: this.repo, input: JSON.stringify({ work }) },
    );
    this.check(`harness orchestrate plan ${idea}`, done);
  }

  ticketsOn(): Promise<boolean> {
    return ticketFlagOn(this.fs, this.repo);
  }

  async issueTitle(issue: number): Promise<string> {
    const done = await this.runner.run(
      "gh",
      ["issue", "view", String(issue), "--json", "title"],
      { cwd: this.repo },
    );
    this.check(`gh issue view ${issue}`, done);
    return (this.json(done.stdout) as { title: string }).title;
  }

  async head(pr: number): Promise<string> {
    const read = await this.view(pr, "headRefOid");
    return (read as { headRefOid: string }).headRefOid;
  }

  async reviewPosted(pr: number, head: string): Promise<boolean> {
    const read = (await this.view(pr, "comments")) as {
      comments: { body: string }[];
    };
    return read.comments.some((comment) =>
      [...comment.body.matchAll(VERDICT)].some(
        (match) =>
          match[1] !== undefined &&
          (match[1].startsWith(head) || head.startsWith(match[1])),
      ),
    );
  }

  async needsInfo(issue: number, reason: string): Promise<void> {
    const signed = signedBody(
      TICK_ENV,
      TICK_COMMAND,
      `Judgment on this idea stopped it: ${reason}\n\nNothing was started for it; the owner decides the next step.`,
    );
    if ("error" in signed) {
      throw new HarnessCliError(signed.error);
    }
    await this.gh(["issue", "edit", String(issue), "--add-label", NEEDS_INFO]);
    await this.gh(["issue", "comment", String(issue), "--body", signed.body]);
  }

  private async gh(args: string[]): Promise<void> {
    const done = await this.runner.run("gh", args, { cwd: this.repo });
    this.check(`gh ${args.slice(0, 2).join(" ")}`, done);
  }

  async attendedPane(idea: string): Promise<string | undefined> {
    const prefix = `idea-${idea}-`;
    const files = await this.fs
      .readdir(this.sessions)
      .catch((error: unknown) => {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") {
          return [];
        }
        throw error;
      });
    let latest: { createdAt: string; callerPane: string } | undefined;
    for (const file of files.filter(
      (f) => f.startsWith(prefix) && f.endsWith(".json"),
    )) {
      const record = JSON.parse(
        await this.fs.readFile(`${this.sessions}/${file}`),
      ) as { createdAt: string; callerPane: string };
      if (latest === undefined || record.createdAt > latest.createdAt) {
        latest = record;
      }
    }
    return latest?.callerPane;
  }

  panes(idea: string): Promise<IdeaPane[]> {
    return this.panesNamed(`idea-${idea}-`);
  }

  livePanes(): Promise<IdeaPane[]> {
    return this.panesNamed("live-proof-");
  }

  loopProofPanes(): Promise<IdeaPane[]> {
    return this.panesNamed("loop-proof-");
  }

  private async panesNamed(prefix: string): Promise<IdeaPane[]> {
    const files = await this.fs
      .readdir(this.sessions)
      .catch((error: unknown) => {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") {
          return [];
        }
        throw error;
      });
    const panes: IdeaPane[] = [];
    for (const file of files.filter(
      (f) => f.startsWith(prefix) && f.endsWith(".json"),
    )) {
      const name = file.slice(0, -".json".length);
      panes.push({ name, state: await this.state(name, file) });
    }
    return panes;
  }

  private async state(name: string, file: string): Promise<PaneState> {
    const record = JSON.parse(
      await this.fs.readFile(`${this.sessions}/${file}`),
    ) as { closedAt?: string; result?: { outcome: "done" | "blocked" } };
    if (record.closedAt !== undefined) {
      return "closed";
    }
    if (record.result !== undefined) {
      return record.result.outcome;
    }
    const done = await this.runner.run(
      "node",
      [
        "skills/bin/harness.mjs",
        "session",
        "wait",
        name,
        "--timeout",
        "1",
        "--json",
      ],
      { cwd: this.repo },
    );
    if (done.code === 0) {
      return (JSON.parse(done.stdout) as { outcome: "done" | "blocked" })
        .outcome;
    }
    if (done.stderr.includes(STILL_WORKING)) {
      return "running";
    }
    this.check(`harness session wait ${name}`, done);
    throw new HarnessCliError(`Could not read the result of ${name}.`);
  }

  private async view(pr: number, field: string): Promise<unknown> {
    const done = await this.runner.run(
      "gh",
      ["pr", "view", String(pr), "--json", field],
      { cwd: this.repo },
    );
    this.check(`gh pr view ${pr}`, done);
    return this.json(done.stdout);
  }
}
