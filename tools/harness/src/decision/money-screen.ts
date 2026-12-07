import type { DecisionBrief } from "./brief.js";
import { matchedText } from "./matched-text.js";

const WORDS =
  /\b(money|monetary|spend(s|ing)?|spent|costs?|costing|costly|billing|billed|bills?|invoic(e|es|ed|ing)|payments?|payable|paid|pay(s|ing)?|prices?|priced|pricing|fees?|subscriptions?|purchas(e|es|ed|ing)|buy(s|ing)?|bought|credit[- ]cards?|overages?|surcharges?)\b/i;

const AMOUNT =
  /[$€£₱] ?\d|\b\d[\d.,]* ?(USD|EUR|GBP|PHP|dollars?|euros?|pesos?)\b|\b(USD|EUR|GBP|PHP) ?\d/i;

const PLAN =
  /\b(free|paid|pro|premium|enterprise)[- ](tier|plan|trial)s?\b|\btrial (period|account|plan)s?\b|\b(upgrad|downgrad|renew)\w*\b[^.?!]{0,30}\b(plan|tier|seats?|licen[cs]es?)\b|\blicen[cs]e (key|fee)s?\b|\bper[- ]seat\b|\b(monthly|annual|yearly|money|hosting|cloud) budgets?\b/i;

const DOMAIN =
  /\bregistrars?\b|\bdomains?( names?)? (registrations?|renewals?|purchases?|transfers?)\b|\b(regist(er|ers|ered|ering)|renew(s|ed|ing)?|transfer(s|red|ring)?)\b[^.?!]{0,30}\bdomain( name)?s?\b/i;

const SERVER =
  /\border(s|ed|ing)? (a|an|the|another|one|two|new) (\w+[- ]){0,2}?(vps|servers?|vms?)\b|\b(rent(s|ed|ing|al)?|leas(e|es|ed|ing)|provision(s|ed|ing)?|resiz(e|es|ed|ing)|upgrad(e|es|ed|ing))\b[^.?!]{0,30}\b(vps|servers?)\b|\b(new|second|another|extra|additional|bigger|larger) (vps|servers?)\b/i;

const BUCKET =
  /\b(cloud|off[- ]?site|s3|r2|b2|gcs|hetzner|cloudflare|backblaze|aws)\b[^.?!]{0,30}\bbuckets?\b|\bbuckets?\b[^.?!]{0,30}\b(cloud|off[- ]?site|hetzner|cloudflare|backblaze|aws)\b|\bobject[- ]storage\b|\bstorage[- ]box(es)?\b/i;

const SEATS =
  /\b(add|adds|adding|added|buy|buys|buying|bought|more|extra|additional|another|two|three|four|five|\d+)\b[^.?!]{0,20}\bseats?\b|\bseats?\b[^.?!]{0,30}\b(github|team|enterprise|org|organi[sz]ation|plan|tier|licen[cs]es?)\b/i;

const NODES =
  /\b(second|another|extra|additional|third|more)\s+nodes?\b|\b(get|gets|getting|got|add|adds|adding|added|buy|buys|buying|bought|rent|rents|renting|rented|order|orders|ordering|ordered|provision|provisions|provisioning|provisioned|launch|launches|launching|launched)\b[^.?!]{0,20}\bnodes?\b/i;

const DROPLET = /\bdroplets?\b/i;

const TRIAL_VERB =
  "(start|starts|started|starting|begin|begins|began|begun|beginning|extend|extends|extended|extending|expire|expires|expired|expiring|convert|converts|converted|converting|end|ends|ended|ending)";

const TRIAL = new RegExp(
  `\\b\\d+[- ](day|days|week|weeks|month|months|year|years)[- ]trials?\\b|\\b${TRIAL_VERB}\\b[^.?!]{0,20}\\btrials?\\b|\\btrials?\\b[^.?!]{0,20}\\b${TRIAL_VERB}\\b`,
  "i",
);

const VENDOR =
  /\bsign(s|ed|ing)?[- ]?ups?\b|\bregist(er|ers|ered|ering)\b[^.?!]{0,20}\b(with|at|on)\b|\bupgrad\w*\b[^.?!]{0,30}\b(to|onto) (a |an |the )?(paid|premium|enterprise|pro|plus|team|business|standard|github|gitlab)\b/i;

const EXTRA_VOLUMES =
  /\b(second|another|extra|additional) (box(es)?|volumes?|disks?)\b|\b(bigger|larger) (\w+ )?(box(es)?|machines?|volumes?|disks?)\b(?! of\b)/i;

const HETZNER_VOLUMES =
  /\bhetzner\b[^.?!]{0,30}\bvolumes?\b|\bblock[- ]storage\b/i;

const SIZED_VOLUMES = /\b\d+ ?(GB|TB) (\w+[- ]){0,2}?(volumes?|disks?)\b/i;

const ATTACHED_VOLUMES =
  /\b(attach(es|ed|ing)?|rent(s|ed|ing)?)\b[^.?!]{0,30}\b(volumes?|disks?)\b/i;

const RECURRING_CHARGES =
  /\b(recurring|monthly|annual|yearly|hourly|extra|additional|one[- ]off) charges?\b|\bcharg(es|ed|ing) (us|the owner)\b/i;

const PATTERNS: readonly RegExp[] = [
  WORDS,
  AMOUNT,
  PLAN,
  DOMAIN,
  SERVER,
  BUCKET,
  SEATS,
  NODES,
  DROPLET,
  TRIAL,
  VENDOR,
  EXTRA_VOLUMES,
  HETZNER_VOLUMES,
  SIZED_VOLUMES,
  ATTACHED_VOLUMES,
  RECURRING_CHARGES,
];

const DOTTED_NAME = /(?<=\w)\.(?=\w)/g;

export const MONEY_SCREEN_REASON =
  "the money screen holds the brief's text, so the owner keeps it: money is the owner's (ADR 0222)";

export function screenedText(
  body: string,
  brief: Pick<
    DecisionBrief,
    "question" | "recommendation" | "reversibility" | "tried"
  >,
  readAllOptions = false,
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
  return [
    matchedText(body, brief, true, readAllOptions),
    brief.reversibility,
    ...tried,
  ]
    .join("\n")
    .replace(/\s+/g, " ");
}

function failureMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function moneyScreenReason(screened: string): string | undefined {
  try {
    const flat = screened.replace(DOTTED_NAME, " ");
    if (
      screened.trim() === "" ||
      PATTERNS.some((pattern) => pattern.test(flat))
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
