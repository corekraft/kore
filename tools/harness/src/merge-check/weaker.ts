import { judgeWorkflow } from "./weaker-workflow.js";
import type { Finding } from "./weaker-support.js";

export type { Finding, FindingKind } from "./weaker-support.js";

export type Side = "main" | "head";

export interface WeakerPorts {
  paths(): Promise<string[]>;
  read(side: Side, path: string): Promise<string | undefined>;
}

export interface WeakerReport {
  verdict: "passes" | "waits";
  checked: string[];
  findings: Finding[];
}

const WORKFLOW = /^\.github\/workflows\/[^/]+\.ya?ml$/;

export class WeakerCheck {
  constructor(private readonly ports: WeakerPorts) {}

  async run(): Promise<WeakerReport> {
    const checked = (await this.ports.paths())
      .filter((path) => WORKFLOW.test(path))
      .sort();
    const findings = (
      await Promise.all(checked.map((path) => this.judge(path)))
    ).flat();
    return {
      verdict: findings.length === 0 ? "passes" : "waits",
      checked,
      findings,
    };
  }

  private async judge(path: string): Promise<Finding[]> {
    const was = await this.ports.read("main", path);
    const now = await this.ports.read("head", path);
    return judgeWorkflow(path, was, now);
  }
}
