import { JudgeError } from "./errors.js";
import { readVerdict } from "./review-verdict-read.js";
import { ruleLabels } from "./review-rules.js";

export interface BranchReviewPorts {
  snapshot(): Promise<{ head: string; diff: string }>;
  spawn(name: string, brief: string): Promise<void>;
  wait(name: string): Promise<{ outcome: "done" | "blocked" }>;
  read(name: string): Promise<string>;
  close(name: string): Promise<void>;
  record(
    head: string,
    findings: number,
    rules?: readonly string[],
  ): Promise<void>;
  light?(diff: string): string | undefined;
}
export interface BranchReviewResult {
  head: string;
  verdict: string;
  findings: string[];
  reason?: string;
}
export class BranchReview {
  constructor(private readonly ports: BranchReviewPorts) {}
  async run(): Promise<BranchReviewResult> {
    const { head, diff } = await this.ports.snapshot();
    if (!diff.trim()) {
      throw new JudgeError(
        "Branch has no diff against main; commit a change before reviewing.",
      );
    }
    const reason = this.ports.light?.(diff);
    if (reason !== undefined) {
      return { head, verdict: "skipped", findings: [], reason };
    }
    const name = `branch-${head.slice(0, 12)}-reviewer`;
    await this.ports.spawn(
      name,
      `Review this committed branch at ${head} against AGENTS.md. Read the files at that commit, not uncommitted changes. Do not post anything or run review post. Diff against main:\n${diff}\nReport with session report --outcome done --summary, ending with VERDICT: none or VERDICT: findings, each finding as file:line | rule | what is wrong | smallest fix, and END VERDICT on its own line. Use outcome blocked if unable to review.`,
    );
    const waited = await this.ports.wait(name);
    let text: string;
    try {
      if (waited.outcome === "blocked") {
        throw new JudgeError(
          "Branch Reviewer blocked; read its session and fix the cause before rerunning.",
        );
      }
      text = await this.ports.read(name);
    } finally {
      await this.ports.close(name);
    }
    const findings = readVerdict(text);
    if (findings === undefined) {
      throw new JudgeError(
        "Branch Reviewer gave no VERDICT block; rerun review run.",
      );
    }
    await this.ports.record(head, findings.length, ruleLabels(findings));
    return { head, verdict: findings.length ? "findings" : "none", findings };
  }
}
