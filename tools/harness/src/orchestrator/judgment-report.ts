import type { PlanRead } from "./judgment-plan.js";

export interface SessionReport {
  summary: string;
  plan?: string;
}

export function readPlanFromReport(plan: string | undefined): PlanRead {
  if (plan === undefined) {
    return {
      ok: false,
      error:
        "The judgment session's report carries no plan; its brief must end with node skills/bin/harness.mjs session report --plan - and the plan on its stdin. Nothing was started; rerun the judgment session.",
    };
  }
  try {
    return { ok: true, raw: JSON.parse(plan) as unknown };
  } catch {
    return {
      ok: false,
      error:
        "The judgment session's stored plan is not valid JSON; it must be one JSON object on the stdin of node skills/bin/harness.mjs session report --plan -. Nothing was started.",
    };
  }
}
