import type { SendBackCategory } from "../ledger/index.js";
import type { QueueItem } from "../queue/index.js";
import type { Clock, FileSystem, Runner } from "../runtime/index.js";
import {
  briefFlags,
  endOnHc,
  settleEnded,
  type SessionRegistry,
} from "../session/index.js";
import type { Terminals } from "../terminal/index.js";
import type { RetroPane, RetroReport } from "./retro-launch.js";
import type {
  Delivery,
  Harness,
  Launch,
  Measured,
  PrecheckVerdict,
  SendBackTier,
} from "./idea-run.js";
import { sendBackFor, type PrecheckReport } from "./precheck-reason.js";

export class HarnessCliError extends Error {}

const HARNESS = "skills/bin/harness.mjs";

/**
 * What a HarnessCli ends its panes with: the session registry and hc's terminals that endOnHc reads and kills
 * through, the stderr a pane it leaves alone is reported on, and the clock settleEnded stamps closedAt with.
 */
export interface PaneEnds {
  registry: SessionRegistry;
  terminals: Terminals;
  stderr: (text: string) => void;
  clock: Clock;
}

/** The Harness port over the real tools: every call is one `harness` or `gh` command through the runner. */
export class HarnessCli implements Harness {
  constructor(
    protected readonly runner: Runner,
    private readonly root: string,
    private readonly ends: PaneEnds,
    private readonly files: Pick<FileSystem, "writeFile">,
  ) {}

  async queue(): Promise<QueueItem[]> {
    const read = this.json(await this.harness("queue", "next", "--json"));
    return (read as { queue: QueueItem[] }).queue;
  }

  async spawn(launch: Launch): Promise<void> {
    await this.harness(
      "session",
      "spawn",
      "--role",
      launch.role,
      "--name",
      launch.name,
      ...(await briefFlags(this.files, this.root, launch.name, launch.brief)),
      "--idea",
      String(launch.issue),
      "--no-wait",
      ...(launch.worktree === true ? ["--worktree"] : []),
      ...(launch.model === undefined ? [] : ["--model", launch.model]),
    );
  }

  async wait(name: string): Promise<"done" | "blocked"> {
    const waited = this.json(
      await this.harness("session", "wait", name, "--json"),
    ) as { outcome: "done" | "blocked" };
    return waited.outcome;
  }

  /**
   * Ends the pane through hc, once its wait has returned: kills its terminal when live, then removes it. When this
   * process ended it (or it was already gone), its record is marked closed so a tick reads it as closed. A pane
   * this process did not spawn is left alone and its record is not marked closed. No ledger event is written
   * (endOnHc and settleEnded, #2787).
   */
  async close(name: string): Promise<void> {
    const ended = await endOnHc(
      this.ends.terminals,
      this.ends.registry,
      name,
      this.ends.stderr,
    );
    if (typeof ended === "object") {
      throw new HarnessCliError(`${ended.error}. Fix that, then rerun.`);
    }
    if (ended === "left") {
      return;
    }
    await settleEnded(this.ends.registry, this.ends.clock, name);
  }

  async delivery(issue: number): Promise<Delivery> {
    const done = await this.runner.run(
      "gh",
      [
        "pr",
        "list",
        "--state",
        "all",
        "--search",
        `Refs #${issue} in:body`,
        "--json",
        "number,mergedAt",
      ],
      { cwd: this.root },
    );
    this.check("gh pr list", done);
    const prs = this.json(done.stdout) as {
      number: number;
      mergedAt: string | null;
    }[];
    const newest = prs.reduce<(typeof prs)[number] | undefined>(
      (best, pr) => (best === undefined || pr.number > best.number ? pr : best),
      undefined,
    );
    return newest === undefined
      ? { merged: false }
      : { pr: newest.number, merged: newest.mergedAt !== null };
  }

  /** `review run`: the Reviewer's verdict is posted for the PR's head, or this throws. */
  async review(pr: number): Promise<void> {
    await this.harness("review", "run", String(pr));
  }

  /**
   * `judge precheck --json`: read-only. It exits 1 on a report that is not ready,
   * so the report is read whatever the code; no report means the precheck itself failed.
   */
  async precheck(pr: number): Promise<PrecheckVerdict> {
    const done = await this.runner.run(
      "node",
      [HARNESS, "judge", "precheck", String(pr), "--json"],
      { cwd: this.root },
    );
    let report: PrecheckReport;
    try {
      report = JSON.parse(done.stdout) as PrecheckReport;
    } catch {
      this.check(`harness judge precheck ${pr}`, {
        ...done,
        code: done.code || 1,
      });
      throw new HarnessCliError(
        "A harness tool printed unreadable output; rerun the command.",
      );
    }
    const sendBack = sendBackFor(report);
    return sendBack === undefined
      ? { sendBack: false }
      : { sendBack: true, ...sendBack };
  }

  /** `judge send-back`: comments the reason on the PR and records the event with its category and the PR head in its label. */
  async sendBack(
    pr: number,
    reason: string,
    category: SendBackCategory,
  ): Promise<void> {
    await this.harness(
      "judge",
      "send-back",
      String(pr),
      "--reason",
      reason,
      "--category",
      category,
    );
  }

  async sendBacks(pr: number): Promise<SendBackTier> {
    const tier = this.json(
      await this.harness("queue", "escalate", String(pr), "--check", "--json"),
    ) as SendBackTier;
    return { count: tier.count, model: tier.model, escalate: tier.escalate };
  }

  async escalate(pr: number): Promise<void> {
    await this.harness("queue", "escalate", String(pr));
  }

  async recordOutcome(idea: string, outcome: Measured): Promise<void> {
    await this.harness(
      "outcome",
      "record",
      "--idea",
      idea,
      "--kind",
      outcome.kind,
      "--source",
      outcome.source,
      "--result",
      outcome.result,
      "--evidence",
      outcome.evidence,
      "--summary",
      outcome.summary,
    );
  }

  /** `retro due --json`: read-only. */
  async retroDue(): Promise<RetroReport> {
    const read = this.json(await this.harness("retro", "due", "--json")) as {
      due: boolean;
      reason?: "count" | "metric";
      metric?: string;
    };
    return read.due && read.reason !== undefined
      ? {
          due: true,
          reason: read.reason,
          ...(read.metric === undefined ? {} : { metric: read.metric }),
        }
      : { due: false };
  }

  /** `retro record`: the owning script writes the ledger event and the marker. */
  async retroRecord(
    reason: string,
  ): Promise<{ recordedAt: string; appended: boolean }> {
    const done = this.json(
      await this.harness("retro", "record", "--reason", reason, "--json"),
    ) as { recordedAt: string; appended: boolean };
    return { recordedAt: done.recordedAt, appended: done.appended };
  }

  /** `session spawn --no-wait` for the retro pane, on the model it names. */
  async spawnRetro(pane: RetroPane): Promise<void> {
    await this.harness(
      "session",
      "spawn",
      "--role",
      pane.role,
      "--name",
      pane.name,
      ...(await briefFlags(this.files, this.root, pane.name, pane.brief)),
      "--model",
      pane.model,
      "--effort",
      pane.effort,
      "--reason",
      pane.reason,
      "--no-wait",
    );
  }

  /** `session wait`, then the retro's proposals: the summary its report carried. */
  async collect(name: string): Promise<{ outcome: string; text: string }> {
    const waited = this.json(
      await this.harness("session", "wait", name, "--json"),
    ) as { outcome: string; summary?: string };
    if (waited.summary === undefined) {
      throw new HarnessCliError(
        `The retro session ${name} settled without a report, so its proposals are not read. Rerun the retro; its last action must be \`node skills/bin/harness.mjs session report\`.`,
      );
    }
    return { outcome: waited.outcome, text: waited.summary };
  }

  protected async harness(...args: string[]): Promise<string> {
    const done = await this.runner.run("node", [HARNESS, ...args], {
      cwd: this.root,
    });
    this.check(`harness ${args.filter((a) => a !== "--json").join(" ")}`, done);
    return done.stdout;
  }

  protected check(what: string, done: { code: number; stderr: string }): void {
    if (done.code !== 0) {
      throw new HarnessCliError(
        `\`${what}\` failed: ${done.stderr.trim() || "no output"}. Fix that, then rerun.`,
      );
    }
  }

  protected json(text: string): unknown {
    try {
      return JSON.parse(text);
    } catch {
      throw new HarnessCliError(
        "A harness tool printed unreadable output; rerun the command.",
      );
    }
  }
}
