import { findSecrets } from './redaction';

export interface Refusal {
  readonly path: string;
  readonly message: string;
}

type Rule = (value: unknown, path: string) => Refusal[];

const MAX_DOCUMENT_BYTES = 64 * 1024;
const MAX_TEXT_CHARACTERS = 80;
const MAX_MINUTES = 1440;
const MAX_STRIP_DAYS = 14;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DATE_TIME_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;
const UTC_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
const ENVIRONMENT_PATTERN = /^[a-z][a-z0-9-]{0,39}$/;
const SLUG_PATTERN = /^[a-z][a-z0-9-]{0,39}$/;
const LANE_SLUG_PATTERN = /^[a-z0-9-]{1,40}$/;
const LANE_PULL_URL_PATTERN = /^https:\/\/github\.com\/corekraft\/kore\/pull\/\d+$/;
const RUN_ID_PATTERN = /^\d{1,20}$/;
const HEAD_SHA_PATTERN = /^[0-9a-f]{8}$/;
const FACTORY_URL_PATTERN = /^https:\/\/github\.com\/corekraft\/kore\/(issues|pull)\/\d+$/;
const RUN_URL_PATTERN = /^https:\/\/github\.com\/corekraft\/kore\/actions\/runs\/\d+$/;
const TICKET_URL_PATTERN = /^https:\/\/github\.com\/[^\s]+\/(issues|pull)\/\d+$/;
const LANE_AGENT_NAME_PATTERN = /^(?![A-Za-z0-9._-]*(ghp_|github_pat_|[0-9a-f]{20}))[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;
const LANE_CAPABILITY_PATTERN = /^(?![a-z0-9/-]*(ghp_|github_pat_|[0-9a-f]{20}))[a-z][a-z0-9-]{0,39}\/[a-z][a-z0-9-]{0,39}$/;

export function checkSnapshot(text: string): Refusal[] {
  const bytes = new TextEncoder().encode(text).byteLength;
  if (bytes > MAX_DOCUMENT_BYTES) {
    return refuse('$', `The document is ${String(bytes)} bytes, over the 65536-byte cap (64 KiB). Remove what the layout does not need.`);
  }
  let value: unknown;
  try {
    value = JSON.parse(text) as unknown;
  } catch (error) {
    return refuse('$', `The document is not JSON: ${error instanceof Error ? error.message : 'unknown error'}. Fix the syntax.`);
  }
  return [...snapshot(value, '$'), ...secretRefusals(value)];
}

function refuse(path: string, message: string): Refusal[] {
  return [{ path, message }];
}

function guard(holds: (value: unknown) => boolean, problem: string): Rule {
  return (value, path) => (holds(value) ? [] : refuse(path, `${path} ${problem}`));
}

function nullable(rule: Rule): Rule {
  return (value, path) => (value === null ? [] : rule(value, path));
}

function list(item: Rule, maximum = Number.POSITIVE_INFINITY): Rule {
  return (value, path) => {
    if (!Array.isArray(value)) return refuse(path, 'should be a list.');
    if (value.length > maximum) return refuse(path, `has ${String(value.length)} items, over the ${String(maximum)}-item limit.`);
    return value.flatMap((entry: unknown, index) => item(entry, `${path}[${String(index)}]`));
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function record(fields: Readonly<Record<string, Rule>>, optional: Readonly<Record<string, Rule>> = {}): Rule {
  const allowed: Readonly<Record<string, Rule>> = { ...fields, ...optional };
  return (value, path) => {
    if (!isRecord(value)) return refuse(path, 'should be an object.');
    const present = (name: string) => Object.hasOwn(value, name);
    return [
      ...Object.keys(fields)
        .filter((name) => !present(name))
        .flatMap((name) => refuse(`${path}.${name}`, `${name} is required, but ${path} has no ${name}. Add it.`)),
      ...Object.keys(value)
        .filter((name) => !Object.hasOwn(allowed, name))
        .flatMap((name) => refuse(`${path}.${name}`, `${path}.${name} is an unknown field. Remove it.`)),
      ...Object.entries(allowed).flatMap(([name, rule]) => (present(name) ? rule(value[name], `${path}.${name}`) : [])),
    ];
  };
}

function mapOf(key: Rule, entry: Rule): Rule {
  return (value, path) =>
    isRecord(value)
      ? Object.entries(value).flatMap(([name, child]) => [...key(name, `${path}.${name}`), ...entry(child, `${path}.${name}`)])
      : refuse(path, 'should be an object.');
}

function oneOf(words: readonly string[]): Rule {
  return guard((value) => typeof value === 'string' && words.includes(value), `should be one of ${words.join(', ')}.`);
}

function wholeNumber(minimum: number, maximum: number): Rule {
  const holds = (value: unknown) => typeof value === 'number' && Number.isInteger(value) && value >= minimum && value <= maximum;
  return guard(holds, `should be a whole number from ${String(minimum)} to ${String(maximum)}.`);
}

function isCalendarDate(text: string): boolean {
  const [year, month, day] = text.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function isDateTime(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length <= MAX_TEXT_CHARACTERS &&
    DATE_TIME_PATTERN.test(value) &&
    isCalendarDate(value.slice(0, 10)) &&
    !Number.isNaN(Date.parse(value))
  );
}

const text = guard((value) => {
  const length = typeof value === 'string' ? Array.from(value).length : 0;
  return length >= 1 && length <= MAX_TEXT_CHARACTERS;
}, `should be text of 1 to ${String(MAX_TEXT_CHARACTERS)} characters.`);
const optionalText = nullable(text);
const dateOnly = guard(
  (value) => typeof value === 'string' && DATE_PATTERN.test(value) && isCalendarDate(value),
  'should be a calendar date, such as 2026-12-16.',
);
const optionalDate = nullable(dateOnly);
const dateTime = guard(isDateTime, 'should be an ISO 8601 date and time, with an offset, of at most 80 characters.');
const optionalDateTime = nullable(dateTime);
const utcDateTime = guard(
  (value) => isDateTime(value) && UTC_PATTERN.test(value),
  'should be an ISO 8601 UTC time, such as 2026-12-16T08:55:00Z.',
);
const optionalUtcDateTime = nullable(utcDateTime);
const ticketUrl = nullable(
  guard(
    (value) => typeof value === 'string' && value.length <= MAX_TEXT_CHARACTERS && TICKET_URL_PATTERN.test(value),
    'should be a GitHub issue or pull request URL of at most 80 characters.',
  ),
);
const environment = guard(
  (value) => typeof value === 'string' && ENVIRONMENT_PATTERN.test(value),
  'should be an environment name, in lower case.',
);
const slug = guard(
  (value) => typeof value === 'string' && SLUG_PATTERN.test(value),
  'should be a slug in lower case, such as app-flags.',
);
const boolean = guard((value) => typeof value === 'boolean', 'should be true or false.');
const minutes = wholeNumber(0, MAX_MINUTES);
const optionalMinutes = nullable(minutes);
const count = wholeNumber(0, Number.MAX_SAFE_INTEGER);
const countOrUnknown = guard(
  (value) => value === 'unknown' || (typeof value === 'number' && Number.isInteger(value) && value >= 0),
  'should be a whole number of 0 or more, or the word unknown.',
);
const ageOrUnknown = guard(
  (value) => value === 'none' || value === 'unknown' || (typeof value === 'number' && Number.isInteger(value) && value >= 0),
  'should be a whole number of hours, or the word none or unknown.',
);
const mergedAtOrUnknown = guard(
  (value) => typeof value === 'string' && (value === 'none' || value === 'unknown' || UTC_PATTERN.test(value)),
  'should be an ISO 8601 UTC time, or the word none or unknown.',
);
const commitOrUnknown = guard(
  (value) => value === 'unknown' || (typeof value === 'string' && /^[0-9a-f]{40}$/.test(value)),
  'should be a 40-character commit, or the word unknown.',
);
const behindOrUnknown = guard(
  (value) => value === true || value === false || value === 'unknown',
  'should be true, false or the word unknown.',
);

const alias = record({ kind: oneOf(['ideafile', 'planfile', 'flagname', 'ticket', 'title']), name: text });
const aliasList = list(alias);
const optionalAliasList = nullable(aliasList);

const idea = record({
  title: text,
  flag: optionalText,
  stage: oneOf(['refine', 'approved', 'building', 'merged', 'outcome']),
  state: oneOf(['queued', 'building', 'merged-unproven', 'worked', 'did-not-work', 'unclear']),
  blocked: nullable(record({ cause: text, sinceHours: count })),
  moneyAsk: boolean,
  asOf: dateTime,
  subjectKey: text,
  lastChange: optionalUtcDateTime,
  goal: text,
  aliases: aliasList,
  fileGone: boolean,
  replaces: optionalAliasList,
});

const cell = record({
  cell: oneOf(['blank', 'off', 'ready', 'active', 'not-proven']),
  since: optionalDate,
  reason: nullable(oneOf(['test failed', 'test unclear'])),
});

const feature = record({
  name: text,
  group: optionalText,
  cells: mapOf(environment, cell),
  asOf: dateTime,
  subjectKey: text,
  lastChange: optionalUtcDateTime,
  aliases: aliasList,
});

const uptime = record({
  state: oneOf(['up', 'down', 'unknown', 'not-measured']),
  lastRecord: optionalDateTime,
  strip: list(record({ date: dateOnly, upMinutes: optionalMinutes, downMinutes: optionalMinutes }), MAX_STRIP_DAYS),
  worstDay: nullable(record({ date: dateOnly, downMinutes: minutes })),
  deploys: nullable(record({ count, downNear: count })),
  asOf: dateTime,
});

const service = record(
  {
    name: text,
    ideas: list(idea),
    features: list(feature),
    uptime: mapOf(environment, uptime),
  },
  { domain: nullable(slug), platform: boolean },
);

const planStep = record({
  alias: text,
  title: text,
  state: oneOf(['done', 'now', 'blocked', 'next', 'later']),
  blockedCause: optionalText,
  replaces: optionalAliasList,
  subjectKey: text,
  lastChange: optionalUtcDateTime,
  link: ticketUrl,
  proofLink: ticketUrl,
});

const plan = record({
  service: text,
  purpose: text,
  source: record({ file: text, version: text }),
  steps: list(planStep),
});

const change = record({
  subjectKey: text,
  kind: oneOf(['created', 'changed', 'stateChanged', 'dropped', 'replaced']),
  before: optionalText,
  after: optionalText,
  observedAt: utcDateTime,
});

const mandate = record(
  {
    name: text,
    label: text,
    tickets: record({ closed: countOrUnknown, total: countOrUnknown }),
    openPulls: countOrUnknown,
    oldestOpenPullHours: ageOrUnknown,
    lastMergedAt: mergedAtOrUnknown,
  },
  { release: record({ nonprodCommit: commitOrUnknown, mainHead: commitOrUnknown, behind: behindOrUnknown }) },
);

const spendUsd = nullable(
  guard((value) => typeof value === 'number' && Number.isFinite(value) && value >= 0, 'should be a number of at least 0.'),
);
const productName = guard((value) => {
  if (typeof value !== 'string' || value.includes('/')) return false;
  const length = Array.from(value).length;
  return length >= 1 && length <= MAX_TEXT_CHARACTERS;
}, 'should be text of 1 to 80 characters with no slash.');
const laneAgentName = guard(
  (value) => typeof value === 'string' && LANE_AGENT_NAME_PATTERN.test(value),
  'should be an agent name of 1 to 80 letters, digits, dots, hyphens and underscores.',
);
const laneAgent = record({
  name: laneAgentName,
  state: oneOf(['working', 'waiting', 'blocked', 'silent', 'done', 'failed']),
});
const laneCapability = record({
  id: guard(
    (value) => typeof value === 'string' && LANE_CAPABILITY_PATTERN.test(value),
    'should be a capability id, <domain>/<slug>, in lower case.',
  ),
  spendTodayUsd: spendUsd,
  agents: list(laneAgent),
});
const laneDomain = record({ domain: slug, spendTodayUsd: spendUsd, capabilities: list(laneCapability) });
const laneUnassigned = record({ spendTodayUsd: spendUsd, agents: list(laneAgent) });
const productLane = nullable(
  record(
    { working: count, blocked: count, spendTodayUsd: spendUsd, asOf: utcDateTime },
    { domains: list(laneDomain), unassigned: laneUnassigned },
  ),
);
const product = record({ slug, name: productName, domains: list(slug), lane: productLane });

const laneSlug = guard(
  (value) => typeof value === 'string' && LANE_SLUG_PATTERN.test(value),
  'should be a slug in lower case, such as agent-runtime.',
);
const optionalLaneSlug = nullable(laneSlug);
const optionalCount = nullable(count);
const pullUrl = guard(
  (value) => typeof value === 'string' && value.length <= MAX_TEXT_CHARACTERS && LANE_PULL_URL_PATTERN.test(value),
  'should be a pull request URL of the kore repository, with a number.',
);

const lane = record({
  schemaVersion: guard((value) => value === 1, 'should be the integer 1.'),
  observedAt: utcDateTime,
  name: laneSlug,
  goal: text,
  now: text,
  lastActivityAt: utcDateTime,
  blockers: list(record({ text, sinceHours: optionalCount }), 5),
  asks: list(record({ text, to: laneSlug }), 5),
  pulls: list(
    record({ title: text, url: pullUrl, checks: oneOf(['passing', 'failing', 'running', 'none']), waitingOn: optionalLaneSlug }),
    10,
  ),
  writers: list(
    record({
      name: laneSlug,
      runtime: oneOf(['host', 'sandbox']),
      state: oneOf(['working', 'done', 'failed', 'stopped']),
      startedAt: utcDateTime,
      startMs: optionalCount,
      memoryMb: optionalCount,
      outcome: oneOf(['none', 'merged', 'sent-back', 'failed']),
    }),
    10,
  ),
  bench: list(record({ row: text, writers: count, startMs: optionalCount, memoryMb: optionalCount, outcome: text }), 20),
  asOf: utcDateTime,
  silent: boolean,
});

const SUBJECT_LISTS = ['currentWork', 'blockers', 'asks', 'pullRequests'];

function listsNeedReadAt(rule: Rule): Rule {
  return (value, path) => {
    const refusals = rule(value, path);
    if (!isRecord(value) || Object.hasOwn(value, 'fieldsReadAt')) return refusals;
    if (!SUBJECT_LISTS.some((name) => Object.hasOwn(value, name))) return refusals;
    return [
      ...refusals,
      ...refuse(`${path}.fieldsReadAt`, `${path} has a list, so it needs fieldsReadAt, the UTC time that Lanes read the lists. Add it.`),
    ];
  };
}

function textOf(maximum: number): Rule {
  return guard((value) => {
    const length = typeof value === 'string' ? Array.from(value).length : 0;
    return length >= 1 && length <= maximum;
  }, `should be text of 1 to ${String(maximum)} characters.`);
}

const subjectLink = guard(
  (value) => typeof value === 'string' && value.length <= MAX_TEXT_CHARACTERS && FACTORY_URL_PATTERN.test(value),
  'should be an issue or pull request URL of the kore repository, with a number.',
);
const subjectItem = record({ title: text, link: subjectLink });
const subjectBlocker = record({ title: text, link: subjectLink, blockerLink: subjectLink, blockerProduct: laneSlug });
const subjectListOf = (item: Rule, maximum: number): Rule => record({ total: count, items: list(item, maximum) });
const subjectRequest = record({
  key: textOf(60),
  title: textOf(120),
  link: subjectLink,
  station: oneOf(['received', 'grilling', 'specced', 'delivering', 'live']),
  spendCents: nullable(count),
  currency: nullable(guard((value) => typeof value === 'string' && /^[A-Z]{3}$/.test(value), 'should be three capital letters, such as USD.')),
  band: oneOf(['normal', 'late', 'old', 'unknown']),
  sign: oneOf(['ok', 'late', 'old', '?']),
});
const laneSubject = listsNeedReadAt(
  record(
    {
      schemaVersion: guard((value) => value === 1, 'should be the integer 1.'),
      kind: oneOf(['lane']),
      product: laneSlug,
      observedAt: utcDateTime,
      stations: record({ received: count, grilling: count, specced: count, delivering: count, live: count }),
      requests: list(subjectRequest, 50),
    },
    {
      fieldsReadAt: utcDateTime,
      currentWork: subjectListOf(subjectItem, 10),
      blockers: subjectListOf(subjectBlocker, 5),
      asks: subjectListOf(subjectItem, 5),
      pullRequests: subjectListOf(subjectItem, 10),
    },
  ),
);

const factoryText = guard((value) => {
  if (typeof value !== 'string' || value.includes('@')) return false;
  const length = Array.from(value).length;
  return length >= 1 && length <= MAX_TEXT_CHARACTERS;
}, `should be text of 1 to ${String(MAX_TEXT_CHARACTERS)} characters with no @.`);
const runId = nullable(
  guard((value) => typeof value === 'string' && RUN_ID_PATTERN.test(value), 'should be a run id of at most 20 digits.'),
);
const runUrl = nullable(
  guard(
    (value) => typeof value === 'string' && value.length <= MAX_TEXT_CHARACTERS && RUN_URL_PATTERN.test(value),
    'should be a run URL of the kore repository, with a number.',
  ),
);
const headSha = nullable(
  guard((value) => typeof value === 'string' && HEAD_SHA_PATTERN.test(value), 'should be 8 lowercase hex characters.'),
);
const ownerUrl = nullable(
  guard(
    (value) => typeof value === 'string' && value.length <= MAX_TEXT_CHARACTERS && FACTORY_URL_PATTERN.test(value),
    'should be an issue or pull request URL of the kore repository, with a number.',
  ),
);
const environmentState = oneOf(['up', 'down', 'unknown']);

const factory = record({
  schemaVersion: guard((value) => value === 1, 'should be the integer 1.'),
  observedAt: utcDateTime,
  main: record(
    {
      state: oneOf(['green', 'red', 'unknown']),
      fullRun: runId,
      pushRun: runId,
      fullRunUrl: runUrl,
      pushRunUrl: runUrl,
      headSha,
      checkedAt: utcDateTime,
    },
    { fullRunCompletedAt: optionalUtcDateTime, pushRunCompletedAt: optionalUtcDateTime },
  ),
  envs: record({ nonprod: environmentState, prod: environmentState }),
  release: nullable(factoryText),
  owner: list(record({ text: factoryText, url: ownerUrl }), 10),
  totals: record({
    openPulls: count,
    openPullsOver2h: count,
    merged24h: count,
    ticketsByTier: list(record({ tier: laneSlug, open: count }), 20),
    terminals: list(record({ host: laneSlug, live: count, working: count }), 4),
  }),
  asOf: utcDateTime,
  stale: boolean,
});

const sandboxItem = record({
  product: laneSlug,
  lane: laneSlug,
  sandbox: laneSlug,
  state: oneOf(['working', 'waiting', 'checked', 'refused', 'failed', 'suspended', 'ended']),
  link: subjectLink,
  observedAt: utcDateTime,
  stale: boolean,
});
const sandboxRows: Rule = (value, path) => {
  if (!Array.isArray(value)) return refuse(path, 'should be a list.');
  if (value.length > 20) return refuse(path, `has ${String(value.length)} items, over the 20-item limit.`);
  return [];
};
const sandboxBlock = record({ total: count, items: sandboxRows });

export function sandboxRowFits(value: unknown): boolean {
  return sandboxItem(value, '$').length === 0;
}

const snapshot = record(
  {
    schemaVersion: guard((value) => value === 1, 'should be the integer 1.'),
    observedAt: utcDateTime,
    generatedAt: dateTime,
    services: list(service),
    plans: list(plan),
    changes: list(change),
  },
  {
    mandates: list(mandate),
    products: list(product),
    lanes: list(lane),
    lanesLeftOut: wholeNumber(1, Number.MAX_SAFE_INTEGER),
    cardsLeftOut: wholeNumber(1, Number.MAX_SAFE_INTEGER),
    laneSubjects: list(laneSubject),
    laneSubjectsLeftOut: wholeNumber(1, Number.MAX_SAFE_INTEGER),
    sandboxes: sandboxBlock,
    factory,
  },
);

function secretRefusals(value: unknown): Refusal[] {
  return findSecrets(value).flatMap((path) =>
    refuse(path, `${path} holds a token or a private path, which the screen refuses. Remove it.`),
  );
}
