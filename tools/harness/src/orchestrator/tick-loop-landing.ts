import type { Runner } from "../runtime/index.js";
import { formatSender, senderFrom } from "../sender/index.js";
import { HarnessCliError } from "./harness-cli.js";
import { TICK_COMMAND, TICK_ENV } from "./tick-cli.js";
import type { ProvenProof } from "./tick-loop-report.js";

const HARNESS = "skills/bin/harness.mjs";
const ENVIRONMENT = "local";
const ISSUE = "3277";
const EVIDENCE_RUN = "git diff --stat origin/main...HEAD";
const LANDING_BRANCH = /loop-proof-land-(.+)-\d{8}$/;
const FIX_COMMAND =
  "Check `gh auth status` and that the checkout is a healthy git repository, then rerun orchestrate tick.";
const PR_NUMBER = /\/pull\/(\d+)/;

export interface Landing {
  flag: string;
  day: string;
  proof: ProvenProof;
  activate: boolean;
}

const failureTitle = (flag: string) => `Live proof failed: ${flag}`;

export class LoopLanding {
  constructor(
    private readonly runner: Pick<Runner, "run">,
    private readonly main: string,
    private readonly env: Record<string, string> = {},
  ) {}

  async land(landing: Landing): Promise<string | undefined> {
    const { flag, day, proof } = landing;
    const branch = `loop-proof-land-${flag}-${day}`;
    const tree = `${this.main}/.claude/worktrees/${branch}`;
    await this.step(
      `No landing worktree was made for ${flag}; remove any stale branch ${branch}, then land the outcome by hand.`,
      () =>
        this.run("git", ["worktree", "add", "-b", branch, tree, proof.commit]),
    );
    await this.step(
      `The landing is kept in ${tree} on branch ${branch}. Finish its remaining steps by hand (record the outcome, turn the flag on if confirmed, commit, push, open the pull request), or discard it with \`git worktree remove --force ${tree}\` and \`git branch -D ${branch}\`.`,
      () => this.finish(tree, branch, landing),
    );
    return this.discard(tree);
  }

  pending(): Promise<string[]> {
    return this.step(FIX_COMMAND, () => this.unmerged());
  }

  fileFailure(flag: string, cause: string, run: string): Promise<void> {
    return this.step(FIX_COMMAND, () => this.file(flag, cause, run));
  }

  private async discard(tree: string): Promise<string | undefined> {
    const remove = ["worktree", "remove", "--force", tree];
    const done = await this.runner.run("git", remove, { cwd: this.main });
    return done.code === 0
      ? undefined
      : `The pull request is open, but ${tree} was not removed: ${done.stderr.trim() || `exit ${done.code}`}. Remove it with \`git ${remove.join(" ")}\`.`;
  }

  private async unmerged(): Promise<string[]> {
    const prs = JSON.parse(
      await this.run("gh", [
        "pr",
        "list",
        "--state",
        "open",
        "--limit",
        "200",
        "--json",
        "headRefName",
      ]),
    ) as { headRefName: string }[];
    const trees = await this.run("git", ["worktree", "list", "--porcelain"]);
    return [...prs.map((pr) => pr.headRefName), ...trees.split("\n")].flatMap(
      (name) => LANDING_BRANCH.exec(name)?.[1] ?? [],
    );
  }

  private async finish(
    tree: string,
    branch: string,
    { flag, proof, activate }: Landing,
  ): Promise<void> {
    const on = activate && proof.result === "confirmed";
    await this.build(tree);
    await this.record(tree, flag, proof);
    if (on) {
      await this.run(
        "node",
        [HARNESS, "flag", "activate", flag, "--environment", ENVIRONMENT],
        tree,
      );
    }
    await this.publish(tree, branch, flag, proof, on);
  }

  private async step<T>(next: string, action: () => Promise<T>): Promise<T> {
    try {
      return await action();
    } catch (error) {
      if (!(error instanceof HarnessCliError)) {
        throw error;
      }
      throw new HarnessCliError(`${error.message}\n\n${next}`);
    }
  }

  private async file(flag: string, cause: string, run: string): Promise<void> {
    const title = failureTitle(flag);
    const sender = senderFrom(TICK_ENV, TICK_COMMAND);
    if ("error" in sender) {
      throw new HarnessCliError(sender.error);
    }
    const open = await this.run("gh", [
      "issue",
      "list",
      "--state",
      "open",
      "--search",
      `"${title}" in:title`,
      "--json",
      "title",
    ]);
    const titles = JSON.parse(open) as { title: string }[];
    if (titles.some((issue) => issue.title === title)) {
      return;
    }
    await this.run("gh", [
      "issue",
      "create",
      "--title",
      title,
      "--label",
      "needs-triage",
      "--label",
      "product-factory",
      "--body",
      `${formatSender(sender)}\n\nThe scheduled live proof of \`${flag}\` in local failed.\n\nRun: ${run}\n\nCause:\n\n${cause}\n\nRefs #${ISSUE}\n`,
    ]);
  }

  private async build(tree: string): Promise<void> {
    for (const pkg of ["tools/harness", "tools/kore"]) {
      await this.run(
        "npm",
        ["ci", "--prefix", pkg, "--ignore-scripts", "--prefer-offline"],
        tree,
      );
    }
    await this.run("npm", ["--prefix", "tools/harness", "run", "build"], tree);
  }

  private async record(
    tree: string,
    flag: string,
    proof: ProvenProof,
  ): Promise<void> {
    await this.run(
      "node",
      [
        HARNESS,
        "outcome",
        "record",
        "--idea",
        proof.idea,
        "--kind",
        "verification",
        "--source",
        "live-run",
        "--result",
        proof.result,
        "--flag",
        flag,
        "--environment",
        ENVIRONMENT,
        "--evidence",
        proof.evidence,
        "--summary",
        proof.summary,
        ...(proof.path === undefined ? [] : ["--path", proof.path]),
      ],
      tree,
    );
  }

  private async publish(
    tree: string,
    branch: string,
    flag: string,
    proof: ProvenProof,
    on: boolean,
  ): Promise<void> {
    const title = on
      ? `chore(flags): turn on ${flag} in local after its live proof`
      : `docs(ideas): record the ${proof.result} live proof of ${flag}`;
    await this.run("git", ["add", "-A", "docs", "infra"], tree);
    await this.run("git", ["commit", "-m", title], tree);
    await this.run("git", ["push", "-u", "origin", branch], tree);
    const evidence = ["--run", EVIDENCE_RUN];
    const opened = await this.run(
      "node",
      [
        HARNESS,
        "pr",
        "open",
        "--title",
        title,
        "--pattern",
        on ? "dark-launched" : "no-behaviour-change",
        "--issue",
        ISSUE,
        "--head",
        branch,
        "--body",
        `The scheduled live proof of \`${flag}\` in local was ${proof.result}. Evidence: ${proof.evidence}`,
        ...(on ? [] : evidence),
      ],
      tree,
    );
    if (on) {
      await this.labelActivation(tree, opened, evidence);
    }
  }

  private async labelActivation(
    tree: string,
    opened: string,
    evidence: string[],
  ): Promise<void> {
    const pr = PR_NUMBER.exec(opened)?.[1];
    if (pr === undefined) {
      throw new HarnessCliError(
        `\`harness pr open\` printed no pull request URL: ${opened.trim()}. Label the PR shape:activation by hand, then run pr evidence.`,
      );
    }
    await this.run(
      "gh",
      ["pr", "edit", pr, "--add-label", "shape:activation"],
      tree,
    );
    await this.run("node", [HARNESS, "pr", "evidence", pr, ...evidence], tree);
  }

  private async run(
    command: string,
    args: string[],
    cwd: string = this.main,
  ): Promise<string> {
    const done = await this.runner.run(command, args, {
      cwd,
      env: { ...this.env, ...TICK_ENV },
    });
    if (done.code !== 0) {
      throw new HarnessCliError(
        `\`${command} ${args.join(" ")}\` failed in ${cwd}: ${done.stderr.trim() || `exit ${done.code}`}`,
      );
    }
    return done.stdout;
  }
}
