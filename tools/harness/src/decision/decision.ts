import { signedBody } from "../sender/index.js";
import { hardLimit, namesHardLimit } from "./hard-limits.js";
import { reservedCategory } from "./reserved.js";

export const DECISION_FLAG = "decision-advisor";

export class DecisionError extends Error {}

export interface DecisionInput {
  readonly idea?: string;
  readonly issue?: string;
  readonly category: string;
  readonly question: string;
  readonly decision: string;
}

export interface IssueTarget {
  readonly number: string;
  readonly repo: string;
}

export interface DecisionTarget extends IssueTarget {
  readonly idea: string;
}

export interface DecisionPorts {
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly flagOn: () => Promise<boolean>;
  readonly llmSizeReleaseOn?: () => Promise<boolean>;
  readonly charterMatcherOn?: () => Promise<boolean>;
  readonly target: (idea: string) => Promise<DecisionTarget>;
  readonly issue: (number: string) => Promise<IssueTarget>;
  readonly post: (target: IssueTarget, body: string) => Promise<string>;
  readonly record: (event: {
    idea?: string;
    label: string;
    number: number;
  }) => Promise<{ ok: true } | { ok: false; message: string }>;
}

export interface Made {
  readonly idea?: string;
  readonly category: string;
  readonly issue: string;
  readonly commentUrl: string;
}

export const CATEGORY_NAME = /^[a-z][a-z0-9-]{0,63}$/;

export function checkTarget(input: {
  readonly idea?: string;
  readonly issue?: string;
}): void {
  const idea = (input.idea ?? "").trim();
  const issue = (input.issue ?? "").trim();
  if ((idea === "") === (issue === "")) {
    throw new DecisionError(
      "Give exactly one of --idea and --issue: --idea is an idea's number or slug, --issue a plain ticket's issue number; not both, and not neither.",
    );
  }
  if (issue !== "" && !/^[1-9]\d*$/.test(issue)) {
    throw new DecisionError(
      `--issue "${issue}" is not an issue number: give the number alone, such as 1435.`,
    );
  }
}

function checked(input: DecisionInput): void {
  checkTarget(input);
  if (!CATEGORY_NAME.test(input.category)) {
    throw new DecisionError(
      `--category "${input.category}" is not a category name: use lowercase letters, digits and "-", starting with a letter, such as "naming".`,
    );
  }
  for (const field of ["question", "decision"] as const) {
    if (input[field].trim() === "") {
      throw new DecisionError(
        `--${field} is empty; say what was asked and what was decided.`,
      );
    }
  }
}

function ownerRoute(input: DecisionInput): string {
  const idea = (input.idea ?? "").trim();
  if (idea !== "") {
    return "put the question to the owner with `harness decision ask --idea <idea>`";
  }
  return `put the question to the owner with \`harness decision ask --issue ${(input.issue ?? "").trim()}\``;
}

interface Matching {
  readonly llmSizeRelease: boolean;
  readonly charterOn: boolean;
}

function refuseReserved(
  input: DecisionInput,
  { llmSizeRelease, charterOn }: Matching,
): void {
  const matched = charterOn
    ? hardLimit(input.question, { isQuestion: true })
    : reservedCategory(input.question, { llmSizeRelease });
  if (matched !== undefined) {
    const named = charterOn
      ? `ADR 0215 hard limit "${matched}", which belongs to the owner.`
      : `reserved category "${matched}", which belongs to the owner (ADR 0120).`;
    throw new DecisionError(
      `The question matches the ${named} Record no decision; ${ownerRoute(input)} instead.`,
    );
  }
  const reserved = charterOn
    ? namesHardLimit(input.category)
    : reservedCategory(input.category) !== undefined;
  if (reserved) {
    throw new DecisionError(
      `The category "${input.category}" is reserved, so a decision cannot be recorded under it. Declare the category the question belongs to, or ${ownerRoute(input)}.`,
    );
  }
}

export async function makeDecision(
  ports: DecisionPorts,
  input: DecisionInput,
): Promise<Made> {
  if (!(await ports.flagOn())) {
    throw new DecisionError(
      `The ${DECISION_FLAG} flag is off, so no decision is recorded. It is turned on only with \`harness flag activate ${DECISION_FLAG}\`.`,
    );
  }
  checked(input);
  refuseReserved(input, {
    llmSizeRelease: (await ports.llmSizeReleaseOn?.()) === true,
    charterOn: (await ports.charterMatcherOn?.()) === true,
  });
  const target: IssueTarget & { readonly idea?: string } =
    (input.issue ?? "").trim() !== ""
      ? await ports.issue((input.issue ?? "").trim())
      : await ports.target((input.idea ?? "").trim());
  const signed = signedBody(
    ports.env,
    "decision make",
    `Decision (${input.category})\n\nQuestion: ${input.question}\n\nDecision: ${input.decision}`,
  );
  if ("error" in signed) {
    throw new DecisionError(signed.error);
  }
  const commentUrl = await ports.post(target, signed.body);
  const where =
    target.idea === undefined
      ? `--number ${target.number}`
      : `--idea ${target.idea}`;
  const recorded = await ports.record({
    ...(target.idea === undefined ? {} : { idea: target.idea }),
    label: input.category,
    number: Number(target.number),
  });
  if (!recorded.ok) {
    throw new DecisionError(
      `The decision was posted at ${commentUrl}, but its ledger event was rejected: ${recorded.message} Record it with \`harness ledger record --source claude --kind decision.made ${where} --label ${input.category} --occurred-at <now, ISO 8601 UTC>\`; do not post the decision again.`,
    );
  }
  return {
    ...(target.idea === undefined ? {} : { idea: target.idea }),
    category: input.category,
    issue: `https://github.com/${target.repo}/issues/${target.number}`,
    commentUrl,
  };
}
