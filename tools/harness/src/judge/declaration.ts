export const PATTERNS = [
  "no-behaviour-change",
  "feature-flagged",
  "dark-launched",
  "branch-by-abstraction",
  "expand-contract",
] as const;
export const NONE = "none";
export const ACTIVATION = "activation";
export const STAGED_RELEASE = "staged-release";
export type Pattern =
  | (typeof PATTERNS)[number]
  | typeof NONE
  | typeof ACTIVATION
  | typeof STAGED_RELEASE;

export type Declaration =
  | {
      ok: true;
      pattern: Pattern;
      idea: string | undefined;
      expandStep: number | undefined;
      reason?: string;
      noFlag?: string;
      liveRun?: string;
    }
  | { ok: false; reason: string };

const FIELD = "Safety pattern:";
const FIX = `Add exactly one \`${FIELD} <pattern>\` line to the PR body (see .github/pull_request_template.md), where <pattern> is one of ${PATTERNS.join(", ")}.`;

const FIELDS = {
  pattern: /^\s*Safety pattern:\s*(.*?)\s*$/i,
  idea: /^\s*Idea:\s*(.*?)\s*$/i,
  expandStep: /^\s*Expand step:\s*(.*?)\s*$/i,
  reason: /^\s*Reason:\s*(.*?)\s*$/i,
  noFlag: /^\s*No flag:\s*(.*?)\s*$/i,
  liveRun: /^\s*Live run:\s*(.*?)\s*$/i,
};

const EXPAND_STEP = /^#(\d+)$/;
const NO_FLAG_FIX =
  "Add exactly one `No flag: <one sentence>` line to the PR body, saying why no flag can hold the change.";
const NO_FLAG_PATTERNS: readonly Pattern[] = [
  "expand-contract",
  "branch-by-abstraction",
];
const EXPAND_FIX =
  "Name the merged expand PR on one `Expand step: #<number>` line in the PR body.";
const REASON_FIX =
  "Add exactly one `Reason: <one sentence>` line to the PR body, saying why no safety pattern fits.";

function lines(body: string, field: keyof typeof FIELDS): string[] {
  const visible = body.replace(/<!--[\s\S]*?-->/g, "");
  const found: string[] = [];
  for (const line of visible.split("\n")) {
    const match = FIELDS[field].exec(line);
    if (match?.[1] !== undefined) {
      found.push(match[1].replace(/^`|`$/g, "").trim());
    }
  }
  return found;
}

const isPattern = (value: string): value is Pattern =>
  [...PATTERNS, NONE, ACTIVATION, STAGED_RELEASE].some(
    (pattern) => pattern === value,
  );

const unknownNone = `Unknown safety pattern "${NONE}". ${FIX}`;
const unknownActivation = `Unknown safety pattern "${ACTIVATION}". ${FIX}`;

export function gateActivation(
  declaration: Declaration,
  activationOn: boolean,
): Declaration {
  return declaration.ok && declaration.pattern === ACTIVATION && !activationOn
    ? { ok: false, reason: unknownActivation }
    : declaration;
}

export const STAGED_RELEASE_OFF =
  "The staged-release pattern is off: the judge-staged-release flag is off in the local overlay, so the judge refuses it. Declare a pattern that fits the diff. The flag turns on only through `harness flag activate`, never by a hand edit of the overlay.";

export function gateStagedRelease(
  declaration: Declaration,
  stagedReleaseOn: boolean,
): Declaration {
  return declaration.ok &&
    declaration.pattern === STAGED_RELEASE &&
    !stagedReleaseOn
    ? { ok: false, reason: STAGED_RELEASE_OFF }
    : declaration;
}

export function parseDeclaration(body: string): Declaration {
  const declared = lines(body, "pattern");
  if (declared.length !== 1) {
    return {
      ok: false,
      reason:
        declared.length === 0
          ? `The PR declares no safety pattern. ${FIX}`
          : `The PR declares ${declared.length} safety patterns; declare exactly one. ${FIX}`,
    };
  }
  const value = declared[0] ?? "";
  if (!isPattern(value)) {
    return {
      ok: false,
      reason:
        value === ""
          ? `The \`${FIELD}\` field is blank. ${FIX}`
          : `Unknown safety pattern "${value}". ${FIX}`,
    };
  }
  const idea = lines(body, "idea")[0];
  const expand = expandStepOf(body, value);
  if (!expand.ok) {
    return expand;
  }
  const reason = value === NONE ? reasonOf(body) : { ok: true as const };
  if (!reason.ok) {
    return reason;
  }
  const flagless = noFlagOf(body, value);
  if (!flagless.ok) {
    return flagless;
  }
  return {
    ok: true,
    pattern: value,
    idea: idea === "" ? undefined : idea,
    expandStep: expand.expandStep,
    ...(reason.reason === undefined ? {} : { reason: reason.reason }),
    ...(flagless.noFlag === undefined ? {} : { noFlag: flagless.noFlag }),
    ...(flagless.liveRun === undefined ? {} : { liveRun: flagless.liveRun }),
  };
}

export function gateNone(
  declaration: Declaration,
  noneOn: boolean,
): Declaration {
  return declaration.ok && declaration.pattern === NONE && !noneOn
    ? { ok: false, reason: unknownNone }
    : declaration;
}

const multipleSentences = (text: string): boolean =>
  /[.!?]\s+\S/.test(text.replace(/[.!?]$/, ""));

export function reasonFault(reason: string): string | undefined {
  if (reason === "") {
    return "The `Reason:` line is blank.";
  }
  return multipleSentences(reason)
    ? "The `Reason:` line has more than one sentence; keep it to one."
    : undefined;
}

function reasonOf(
  body: string,
): { ok: true; reason?: string } | { ok: false; reason: string } {
  const named = lines(body, "reason");
  if (named.length === 0) {
    return {
      ok: false,
      reason: `The PR declares safety pattern none with no reason. ${REASON_FIX}`,
    };
  }
  if (named.length > 1) {
    return {
      ok: false,
      reason: `The PR gives ${named.length} reasons; give exactly one Reason line. ${REASON_FIX}`,
    };
  }
  const reason = named[0] ?? "";
  const fault = reasonFault(reason);
  return fault === undefined
    ? { ok: true, reason }
    : { ok: false, reason: `${fault} ${REASON_FIX}` };
}

function noFlagOf(
  body: string,
  pattern: Pattern,
):
  | { ok: true; noFlag?: string; liveRun?: string }
  | { ok: false; reason: string } {
  const named = lines(body, "noFlag");
  if (named.length === 0) {
    return { ok: true };
  }
  if (!NO_FLAG_PATTERNS.includes(pattern)) {
    return {
      ok: false,
      reason: `The PR declares safety pattern ${pattern} with a \`No flag:\` line. Remove the \`No flag:\` line, or declare \`expand-contract\` or \`branch-by-abstraction\` for a first-install change.`,
    };
  }
  if (named.length > 1) {
    return {
      ok: false,
      reason: `The PR gives ${named.length} \`No flag:\` lines; give exactly one. ${NO_FLAG_FIX}`,
    };
  }
  const noFlag = named[0] ?? "";
  if (noFlag === "") {
    return {
      ok: false,
      reason: `The \`No flag:\` line is blank. ${NO_FLAG_FIX}`,
    };
  }
  if (multipleSentences(noFlag)) {
    return {
      ok: false,
      reason: `The \`No flag:\` line has more than one sentence; keep it to one. ${NO_FLAG_FIX}`,
    };
  }
  const liveRuns = lines(body, "liveRun");
  if (liveRuns.length > 1) {
    return {
      ok: false,
      reason: `The PR gives ${liveRuns.length} \`Live run:\` lines; give exactly one.`,
    };
  }
  const liveRun = liveRuns[0] ?? "";
  return {
    ok: true,
    noFlag,
    ...(liveRun === "" ? {} : { liveRun }),
  };
}

function expandStepOf(
  body: string,
  pattern: Pattern,
):
  { ok: true; expandStep: number | undefined } | { ok: false; reason: string } {
  const named = lines(body, "expandStep");
  if (named.length === 0) {
    return { ok: true, expandStep: undefined };
  }
  if (named.length > 1) {
    return {
      ok: false,
      reason: `The PR names ${named.length} expand steps; name exactly one expand step. ${EXPAND_FIX}`,
    };
  }
  if (pattern !== "expand-contract") {
    return {
      ok: false,
      reason: `Expand step applies only to expand-contract, but the PR declares ${pattern}. Remove the \`Expand step:\` line.`,
    };
  }
  const number = EXPAND_STEP.exec(named[0] ?? "")?.[1];
  return number === undefined
    ? {
        ok: false,
        reason: `Expand step "${named[0]}" is not a PR number. ${EXPAND_FIX}`,
      }
    : { ok: true, expandStep: Number(number) };
}
