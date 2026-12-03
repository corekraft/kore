import {
  PROPOSALS_BEGIN,
  PROPOSALS_END,
  RETRO_CAP,
} from "./retro-proposals.js";

export const RETRO_MODEL = "claude-sonnet-5-5";
export const RETRO_EFFORT = "high";

export const RETRO_REASON = "retro runs on Sonnet at high effort (ADR 0118)";

export const RETRO_ROLE = "reader";

export const RETRO_FLAG = "automatic-retro";

export function retroBrief(reason: string): string {
  const proposals = `End with your proposals as one JSON array, one object per idea with the string fields title, hypothesis, expectedOutcome, measurement, safetyPattern, metric, direction (up or down) and window (such as 14d), between a line ${PROPOSALS_BEGIN} and a line ${PROPOSALS_END}`;
  const finish =
    ", then, as your last action, run `node skills/bin/harness.mjs session report --outcome done --summary - <<'EOF'` with your proposals on the lines after it, then a line that reads EOF.";
  return `Run the /retro skill: review the sessions since the last retrospective and end with ranked proposals. Propose only; change no file and record nothing. The trigger (${reason}) is already recorded. ${proposals}${finish} A tool files the first ${RETRO_CAP} as ideas and drops the rest, so rank them.`;
}

export type RetroReport =
  { due: false } | { due: true; reason: "count" | "metric"; metric?: string };

export interface RetroPane {
  role: typeof RETRO_ROLE;
  name: string;
  model: typeof RETRO_MODEL;
  effort: typeof RETRO_EFFORT;
  reason: string;
  brief: string;
}

export interface RetroPorts {
  flagOn(): Promise<boolean>;
  due(): Promise<RetroReport>;
  record(reason: string): Promise<{ recordedAt: string; appended: boolean }>;
  spawn(pane: RetroPane): Promise<void>;
}

export type RetroLaunchResult =
  | { status: "flag-off" | "not-due" | "already-triggered" }
  | { status: "launched"; reason: string; name: string };

export class RetroLaunch {
  constructor(private readonly ports: RetroPorts) {}

  async run(): Promise<RetroLaunchResult> {
    if (!(await this.ports.flagOn())) {
      return { status: "flag-off" };
    }
    const report = await this.ports.due();
    if (!report.due) {
      return { status: "not-due" };
    }
    const reason =
      report.reason === "metric" ? `metric:${report.metric}` : report.reason;
    const recorded = await this.ports.record(reason);
    if (!recorded.appended) {
      return { status: "already-triggered" };
    }
    const name = `retro-${recorded.recordedAt
      .slice(0, 16)
      .replace(/[-:]/g, "")
      .replace("T", "-")}`;
    await this.ports.spawn({
      role: RETRO_ROLE,
      name,
      model: RETRO_MODEL,
      effort: RETRO_EFFORT,
      reason: RETRO_REASON,
      brief: retroBrief(reason),
    });
    return { status: "launched", reason, name };
  }
}
