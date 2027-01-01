import { createHash } from "node:crypto";
import { readPlan, type PlanStep, type TicketFacts } from "./plan-reader.js";

export { ticketFactsOf, type PlanTicketRead } from "./plan-tickets.js";

export interface PlanBlockInput {
  service: string;
  planFile: string;
  text: string;
}

export interface PlanBlockStep {
  alias: string;
  title: string;
  state: "done" | "now" | "blocked" | "next" | "later";
  blockedCause: string | null;
  replaces: null;
  subjectKey: string;
  lastChange: null;
  link: string | null;
  proofLink: string | null;
}

export interface PlanBlock {
  service: string;
  purpose: string;
  source: { file: string; version: string };
  steps: PlanBlockStep[];
}

export class PlanBlockError extends Error {}

export function planBlockOf(
  input: PlanBlockInput,
  tickets: TicketFacts = new Map(),
): PlanBlock {
  const reading = readPlan(input.text, tickets);
  if (reading.purpose === null) {
    throw new PlanBlockError(
      `infra/plans/${input.planFile} has no Purpose section. Add a "## Purpose" heading with a first sentence under it.`,
    );
  }
  return {
    service: input.service,
    purpose: reading.purpose,
    source: {
      file: `infra/plans/${input.planFile}`,
      version: createHash("sha256")
        .update(input.text)
        .digest("hex")
        .slice(0, 12),
    },
    steps: reading.steps.map((step, index) =>
      stepBlockOf(input.service, index, step),
    ),
  };
}

function stepBlockOf(
  service: string,
  index: number,
  step: PlanStep,
): PlanBlockStep {
  const alias = `step-${index}`;
  return {
    alias,
    title: step.title,
    state: step.state,
    blockedCause: step.reason,
    replaces: null,
    subjectKey: `${service}:planstep:${alias}`,
    lastChange: null,
    link: step.link,
    proofLink: step.proofLink,
  };
}
