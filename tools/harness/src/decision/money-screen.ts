import type { DecisionBrief } from "./brief.js";
import { matchedText } from "./matched-text.js";

const WORDS =
  /\b(money|monetary|spend(s|ing)?|spent|costs?|costing|costly|billing|billed|invoic(e|es|ed|ing)|payments?|payable|paid|pay(s|ing)?|prices?|priced|pricing|fees?|subscriptions?|purchas(e|es|ed|ing)|buy(s|ing)?|bought|credit[- ]cards?)\b/i;

const AMOUNT =
  /[$€£₱] ?\d|\b\d[\d.,]* ?(USD|EUR|GBP|PHP|dollars?|euros?|pesos?)\b|\b(USD|EUR|GBP|PHP) ?\d/i;

const PLAN =
  /\b(free|paid|pro|premium|enterprise)[- ](tier|plan|trial)s?\b|\btrial (period|account|plan)s?\b|\b(upgrad|downgrad|renew)\w*\b[^.?!]{0,30}\b(plan|tier|seats?|licen[cs]es?)\b|\blicen[cs]e (key|fee)s?\b|\bper[- ]seat\b|\b(monthly|annual|yearly|money|hosting|cloud) budgets?\b/i;

const DOMAIN =
  /\bregistrars?\b|\bdomains?( names?)? (registrations?|renewals?|purchases?|transfers?)\b|\b(regist(er|ers|ered|ering)|renew(s|ed|ing)?|transfer(s|red|ring)?)\b[^.?!]{0,30}\bdomain( name)?s?\b/i;

const SERVER =
  /\border(s|ed|ing)? (a|an|the|another|one|two|new) (\w+[- ]){0,2}?(vps|servers?|vms?)\b|\b(rent(s|ed|ing|al)?|leas(e|es|ed|ing)|provision(s|ed|ing)?|resiz(e|es|ed|ing)|upgrad(e|es|ed|ing))\b[^.?!]{0,30}\b(vps|servers?)\b|\b(new|second|another|extra|additional|bigger|larger) (vps|servers?)\b/i;

const BUCKET =
  /\b(cloud|off[- ]?site|s3|r2|b2|gcs|hetzner|cloudflare|backblaze|aws)\b[^.?!]{0,30}\bbuckets?\b|\bbuckets?\b[^.?!]{0,30}\b(cloud|off[- ]?site|hetzner|cloudflare|backblaze|aws)\b/i;

const PATTERNS: readonly RegExp[] = [
  WORDS,
  AMOUNT,
  PLAN,
  DOMAIN,
  SERVER,
  BUCKET,
];

export const MONEY_SCREEN_REASON =
  "the money screen holds the brief's text, so the owner keeps it: money is the owner's (ADR 0222)";

export function screenedText(
  body: string,
  brief: Pick<
    DecisionBrief,
    "question" | "recommendation" | "reversibility" | "tried"
  >,
): string {
  const tried =
    brief.tried === undefined
      ? []
      : [
          brief.tried.flag,
          brief.tried.split,
          brief.tried.staged,
          brief.tried.alternative,
          brief.tried.firstStep,
        ];
  return [matchedText(body, brief, true), brief.reversibility, ...tried]
    .join("\n")
    .replace(/\s+/g, " ");
}

function failureMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function moneyScreenReason(screened: string): string | undefined {
  try {
    if (
      screened.trim() === "" ||
      PATTERNS.some((pattern) => pattern.test(screened))
    ) {
      return MONEY_SCREEN_REASON;
    }
    return undefined;
  } catch (error) {
    return `the money screen threw (${failureMessage(error)}), so the owner keeps it: money is the owner's (ADR 0222)`;
  }
}

export function moneyScreenHolds(screened: string): boolean {
  return moneyScreenReason(screened) !== undefined;
}
