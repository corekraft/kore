import type { DecisionBrief } from "./brief.js";
import { matchedText } from "./matched-text.js";

const WORDS =
  /\b(money|monetary|spend(s|ing)?|spent|billing|billed|bills?|invoic(e|es|ed|ing)|payments?|payable|paid|pay(s|ing)?|prices?|priced|pricing|fees?|subscriptions?|purchas(e|es|ed|ing)|buy(s|ing)?|bought|credit[- ]cards?|overages?|surcharges?)\b/i;

const COST_KIND =
  /\b(all-in|running|operating|hosting|cloud|servers?|vps|storage|bandwidth|egress|traffic|compute|infrastructure|api|models?|llm|inference|licen[cs]es?|licensing|vendors?|providers?|service|support|domain|monthly|annual|yearly|hourly|weekly|daily|recurring|one[- ]off|up[- ]?front|set[- ]?up|total|ongoing|added|higher|new|extra|additional|financial|real|actual) (costs?|costing|costly)\b/i;

const COST_AFTER_SUBJECT =
  /\b(vps|servers?|machines?|hosting|hosted|vendors?|providers?|suppliers?|accounts?|licen[cs]es?|budgets?|hetzner|cloudflare|backblaze|aws|azure|gcp|google cloud|digitalocean|resend|agentmail|anthropic|openai|claude|github (team|enterprise|actions|copilot))\b[^.?!]{0,40}\b(costs?|costing|costly)\b/i;

const COST_BEFORE_SUBJECT =
  /\b(costs?|costing|costly)\b[^.?!]{0,40}\b(vps|servers?|machines?|hosting|hosted|vendors?|providers?|suppliers?|accounts?|licen[cs]es?|budgets?|hetzner|cloudflare|backblaze|aws|azure|gcp|google cloud|digitalocean|resend|agentmail|anthropic|openai|claude|github (team|enterprise|actions|copilot))\b/i;

const COST_LABEL_AFTER_SUBJECT =
  /\b(vps|servers?|machines?|hosting|hosted|vendors?|providers?|suppliers?|accounts?|licen[cs]es?|budgets?|hetzner|cloudflare|backblaze|aws|azure|gcp|google cloud|digitalocean|resend|agentmail|anthropic|openai|claude|github (team|enterprise|actions|copilot))\b[^.?!]{0,40}[.?!]\W{1,8}costs?\b\W{0,3}:/i;

const COST_LABEL =
  /\bcosts?: [^.?!]{0,30}\b(ongoing|recurring|monthly|annual|yearly|hourly|doubles?|twice|triples?|higher|rises?|managed)\b/i;

const COST_AMOUNT =
  /\bcosts?\W{1,5}(?!of\b)(\w+ ){0,2}?(more|less|twice|half|double|triple|\w+ times|a few|a lot)\b/i;

const COST_GROWTH =
  /\bcosts?\W{1,5}(will |may |can )?(go(es)? up|rises?|grows?|increases?|doubles?|triples?|per \w+)\b/i;

const COST_CHANGE =
  /\b(doubl|tripl|halv|rais|lower|reduc|increas|cut)\w* (the |our |its )?(\w+ )?costs?\b/i;

const REGISTRATION = /\b(annual|yearly|monthly) (registrations?|renewals?)\b/i;

const COST_PERIOD =
  /\b(costs?|costing|costly)\b[^.?!]{0,20}\b(per|an?|each|every) (hour|day|month|quarter|year|seat|user)\b/i;

const COST_NUMBER = /\b(costs?|costing|costly):? (\w+ ){0,2}?\d/i;

const COST_PHRASE = /\b(costs?|costing|costly) (nothing|more|less|extra|us)\b/i;

const COST_PAYER =
  /\b(costs?|costing|costly) (the owner|you)\b(?![^.?!]{0,30}\b(time|attention)\b)/i;

const COST_QUESTION =
  /\b(how much|what)\b[^.?!]{0,40}\b(costs?|costing|costly)\b/i;

const COST_APPROVAL =
  /\b(approv|authori[sz]|fund)\w*\b[^.?!]{0,20}\b(costs?|costing|costly)\b/i;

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

const VENDOR_ADD_ON =
  /\b(hetzner|cloudflare|backblaze|aws|azure|gcp|google cloud|digitalocean|resend|agentmail|github)\b[^.?!]{0,40}\badd-?ons?\b|\badd-?ons?\b[^.?!]{0,40}\b(hetzner|cloudflare|backblaze|aws|azure|gcp|google cloud|digitalocean|resend|agentmail|github)\b/i;

const VENDOR_BACKUPS =
  /\b(enabl(e|es|ed|ing)|activat(e|es|ed|ing)|turn(s|ed|ing)? on|order(s|ed|ing)?)\b[^.?!]{0,20}\bhetzner('s)? (\w+ )?(backups?|snapshots?)\b/i;

const USAGE_BASED = /\busage[- ]based\b|\bpay[- ]as[- ]you[- ]go\b/i;

const PATTERNS: readonly RegExp[] = [
  WORDS,
  COST_KIND,
  COST_AFTER_SUBJECT,
  COST_BEFORE_SUBJECT,
  COST_LABEL_AFTER_SUBJECT,
  COST_LABEL,
  COST_AMOUNT,
  COST_GROWTH,
  COST_CHANGE,
  REGISTRATION,
  COST_PERIOD,
  COST_NUMBER,
  COST_PHRASE,
  COST_PAYER,
  COST_QUESTION,
  COST_APPROVAL,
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
  VENDOR_ADD_ON,
  VENDOR_BACKUPS,
  USAGE_BASED,
];

const ZERO_NOT_DIGIT_RUN =
  "(?<![\\d.,'’\\u00a0\\u202f])(?<!\\d[ \\u00a0\\u202f])";

const ZERO_PERIOD =
  "(?: (?:a|an|per|each|every) (?:hour|day|month|quarter|year|seat|user))?";

const ZERO_AMOUNT = new RegExp(
  [
    `[$€£₱] ?0+(?:[.,]0+)?(?![.,]?\\d)${ZERO_PERIOD}`,
    `\\b(?:USD|EUR|GBP|PHP) ?0+(?:[.,]0+)?(?![.,]?\\d)${ZERO_PERIOD}`,
    `\\b0+(?:[.,]0+)? ?(?:USD|EUR|GBP|PHP|dollars?|euros?|pesos?)\\b${ZERO_PERIOD}`,
    `\\bcosts?:? 0+(?:[.,]0+)?(?![.,]?\\d)${ZERO_PERIOD}`,
  ]
    .map((alternative) => `${ZERO_NOT_DIGIT_RUN}${alternative}`)
    .join("|"),
  "gi",
);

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
    const flat = screened.replace(ZERO_AMOUNT, " ").replace(DOTTED_NAME, " ");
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
