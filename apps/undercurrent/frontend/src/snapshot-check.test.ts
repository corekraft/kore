import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { checkSnapshot, type Refusal } from './snapshot-check';

const FIXTURES = join(import.meta.dirname, '..', '..', 'schema', 'fixtures');
const REJECTED = ['ghp_', 'github_pat_', '-----BEGIN', '/home/', '/Users/', '~/'];

function fixture(name: string): string {
  return readFileSync(join(FIXTURES, name), 'utf8');
}

function changed(mutate: (snapshot: Record<string, unknown>) => void): string {
  const snapshot = JSON.parse(fixture('plan-undercurrent.json')) as Record<string, unknown>;
  mutate(snapshot);
  return JSON.stringify(snapshot);
}

function firstStep(snapshot: Record<string, unknown>): Record<string, unknown> {
  return (snapshot.plans as { steps: Record<string, unknown>[] }[])[0].steps[0];
}

function refusalsAt(refusals: Refusal[], path: string): Refusal[] {
  return refusals.filter((refusal) => refusal.path === path);
}

test('accepts every fixture of schema/fixtures, and refuses each file named refused-', () => {
  const names = readdirSync(FIXTURES).filter((file) => file.endsWith('.json'));
  for (const name of names.sort((left, right) => left.localeCompare(right))) {
    const refusals = checkSnapshot(fixture(name));
    if (name.startsWith('refused-')) {
      expect(refusals.length, `${name} was accepted`).toBeGreaterThan(0);
    } else {
      expect(refusals, `${name} was refused`).toStrictEqual([]);
    }
  }
});

test('accepts a strip day whose minutes are both null, because no canary record means not measured', () => {
  const snapshot = JSON.parse(fixture('all-well.json')) as { services: { uptime: Record<string, { strip: unknown[] }> }[] };
  const strip = snapshot.services[0]?.uptime['kore-prod']?.strip ?? [];
  strip[0] = { date: '2026-12-10', upMinutes: null, downMinutes: null };
  expect(checkSnapshot(JSON.stringify(snapshot))).toStrictEqual([]);
});

test('refuses an unknown field and names it', () => {
  const refusals = checkSnapshot(fixture('refused-unknown-field.json'));
  const named = refusals.filter((refusal) => refusal.path.endsWith('.colour'));
  expect(named).toHaveLength(1);
  expect(named[0]?.message).toContain('unknown field');
});

test('counts the 64 KiB cap in UTF-8 bytes, with no Buffer in scope', () => {
  vi.stubGlobal('Buffer', undefined);
  try {
    expect(checkSnapshot('é'.repeat(40_000))[0]?.message).toContain('over the 65536-byte cap');
  } finally {
    vi.unstubAllGlobals();
  }
});

test('refuses a text of 81 characters and accepts one of 80', () => {
  const titled = (length: number) =>
    changed((snapshot) => {
      firstStep(snapshot).title = 'x'.repeat(length);
    });
  expect(refusalsAt(checkSnapshot(titled(80)), '$.plans[0].steps[0].title')).toStrictEqual([]);
  expect(refusalsAt(checkSnapshot(titled(81)), '$.plans[0].steps[0].title')).toHaveLength(1);
});

test('refuses a step state outside done, now, blocked, next and later', () => {
  const refusals = checkSnapshot(changed((snapshot) => {
    firstStep(snapshot).state = 'shipped';
  }));
  expect(refusalsAt(refusals, '$.plans[0].steps[0].state')).toHaveLength(1);
});

test('refuses a step that omits a field of the layout, and names the field', () => {
  const refusals = checkSnapshot(changed((snapshot) => {
    delete firstStep(snapshot).proofLink;
  }));
  expect(refusals.some((refusal) => refusal.message.includes('proofLink is required'))).toBe(true);
});

test('refuses a date that the calendar does not have, and a time with an offset', () => {
  const feb30 = checkSnapshot(changed((snapshot) => {
    snapshot.observedAt = '2026-02-30T00:00:00Z';
  }));
  const offset = checkSnapshot(changed((snapshot) => {
    snapshot.observedAt = '2026-12-16T08:55:00+01:00';
  }));
  expect(refusalsAt(feb30, '$.observedAt')).toHaveLength(1);
  expect(refusalsAt(offset, '$.observedAt')).toHaveLength(1);
});

test('refuses a link that is not a GitHub issue or pull URL', () => {
  const refusals = checkSnapshot(changed((snapshot) => {
    firstStep(snapshot).link = 'https://example.com/issues/1';
  }));
  expect(refusalsAt(refusals, '$.plans[0].steps[0].link')).toHaveLength(1);
});

test.each(REJECTED)('refuses a snapshot whose plan step holds %s, and names the step title', (rejected) => {
  const refusals = checkSnapshot(changed((snapshot) => {
    firstStep(snapshot).title = `Read ${rejected} now`;
  }));
  expect(refusals.map((refusal) => refusal.message)).toStrictEqual([
    '$.plans[0].steps[0].title holds a token or a private path, which the screen refuses. Remove it.',
  ]);
});

interface ShippedPlan {
  readonly service: string;
  readonly source: { readonly file: string };
  readonly steps: readonly { readonly alias: string; readonly title: string; readonly state: string }[];
}

test('accepts the shipped cockpit snapshot, which holds the steps of plan 24 with a state each', () => {
  const shipped = readFileSync(join(import.meta.dirname, '..', 'public', 'cockpit-snapshot.json'), 'utf8');
  expect(checkSnapshot(shipped)).toStrictEqual([]);

  const plans = (JSON.parse(shipped) as { plans: ShippedPlan[] }).plans;
  const plan = plans.find((entry) => entry.source.file === 'infra/plans/24-undercurrent-cockpit.md');
  expect(plan?.service).toBe('undercurrent');
  expect(plan?.steps.map((step) => step.alias)).toStrictEqual(
    Array.from({ length: 11 }, (_unused, index) => `step-${String(index)}`),
  );
  expect(plan?.steps[0]?.title).toBe('Step 0: Research And Decisions, Done First');
  for (const step of plan?.steps ?? []) {
    expect(['done', 'now', 'blocked', 'next', 'later'], `${step.alias} has no state`).toContain(step.state);
  }
});

function withSection(section: unknown): string {
  return changed((snapshot) => {
    snapshot.mandates = section;
  });
}

test('accepts a snapshot with a mandates section, and one without it', () => {
  const section = JSON.parse(readFileSync(join(import.meta.dirname, 'fixtures', 'mandates-section.json'), 'utf8')) as unknown;
  expect(checkSnapshot(withSection(section))).toStrictEqual([]);
  expect(checkSnapshot(changed(() => undefined))).toStrictEqual([]);
});

test('refuses a mandate with a field the layout does not name', () => {
  const refusals = checkSnapshot(withSection([{ name: 'names', label: 'tier:now-2', colour: 'red' }]));
  expect(refusals.map((refusal) => refusal.path)).toContain('$.mandates[0].colour');
});

test('refuses a mandate count that is neither a whole number nor the word unknown', () => {
  const section = [
    {
      name: 'names',
      label: 'tier:now-2',
      tickets: { closed: 'many', total: 3 },
      openPulls: 0,
      oldestOpenPullHours: 'none',
      lastMergedAt: 'none',
    },
  ];
  expect(checkSnapshot(withSection(section)).map((refusal) => refusal.path)).toContain('$.mandates[0].tickets.closed');
});

test('refuses a mandate that holds a token, so the screen never shows one', () => {
  const token = ['ghp', '_', 'x'.repeat(36)].join('');
  const section = [
    { name: token, label: 'tier:now-2', tickets: { closed: 0, total: 0 }, openPulls: 0, oldestOpenPullHours: 'none', lastMergedAt: 'none' },
  ];
  expect(checkSnapshot(withSection(section)).length).toBeGreaterThan(0);
});

function firstService(snapshot: Record<string, unknown>): Record<string, unknown> {
  return (snapshot.services as Record<string, unknown>[])[0];
}

test('accepts the products fixture of the frontend', () => {
  const text = readFileSync(join(import.meta.dirname, 'fixtures', 'products.json'), 'utf8');
  expect(checkSnapshot(text)).toStrictEqual([]);
});

test('refuses a product name that holds a private path, and says so twice', () => {
  const refusals = checkSnapshot(changed((snapshot) => {
    snapshot.products = [{ slug: 'demo', name: '/home/agent', domains: ['demo'], lane: null }];
  }));
  expect(refusals.map((refusal) => refusal.message)).toStrictEqual([
    '$.products[0].name should be text of 1 to 80 characters with no slash.',
    '$.products[0].name holds a token or a private path, which the screen refuses. Remove it.',
  ]);
});

test('refuses a service domain that is not a slug', () => {
  const refusals = checkSnapshot(changed((snapshot) => {
    firstService(snapshot).domain = 'Not A Slug';
  }));
  expect(refusals.map((refusal) => refusal.path)).toStrictEqual(['$.services[0].domain']);
});

function lanesOf(snapshot: Record<string, unknown>): Record<string, unknown>[] {
  return snapshot.lanes as Record<string, unknown>[];
}

function withLanes(mutate: (snapshot: Record<string, unknown>) => void): string {
  const snapshot = JSON.parse(fixture('snapshot-with-lanes.json')) as Record<string, unknown>;
  mutate(snapshot);
  return JSON.stringify(snapshot);
}

test('accepts the snapshot with lanes, an empty lanes block and a snapshot with no lanes block', () => {
  expect(checkSnapshot(fixture('snapshot-with-lanes.json'))).toStrictEqual([]);
  expect(checkSnapshot(withLanes((snapshot) => { snapshot.lanes = []; }))).toStrictEqual([]);
  expect(checkSnapshot(fixture('all-well.json'))).toStrictEqual([]);
});

test('refuses a lane that lacks asOf or silent, and names the field', () => {
  for (const field of ['asOf', 'silent']) {
    const refusals = checkSnapshot(withLanes((snapshot) => { Reflect.deleteProperty(lanesOf(snapshot)[0], field); }));
    expect(refusals.map((refusal) => refusal.path)).toStrictEqual([`$.lanes[0].${field}`]);
  }
});

test('refuses a lane with an unknown field, a silent that is not a boolean and an asOf with an offset', () => {
  expect(checkSnapshot(withLanes((snapshot) => { lanesOf(snapshot)[0].colour = 'red'; })).map((refusal) => refusal.path)).toStrictEqual([
    '$.lanes[0].colour',
  ]);
  expect(checkSnapshot(withLanes((snapshot) => { lanesOf(snapshot)[0].silent = 'no'; })).map((refusal) => refusal.path)).toStrictEqual([
    '$.lanes[0].silent',
  ]);
  expect(checkSnapshot(withLanes((snapshot) => { lanesOf(snapshot)[0].asOf = '2026-12-21T16:30:00+01:00'; })).map((refusal) => refusal.path)).toStrictEqual([
    '$.lanes[0].asOf',
  ]);
});

test('refuses the fields of a lane record that the lane record schema refuses', () => {
  const paths = (mutate: (lane: Record<string, unknown>) => void) =>
    checkSnapshot(withLanes((snapshot) => { mutate(lanesOf(snapshot)[0]); })).map((refusal) => refusal.path);
  expect(paths((lane) => { lane.name = 'Not A Slug'; })).toStrictEqual(['$.lanes[0].name']);
  expect(paths((lane) => { lane.schemaVersion = 2; })).toStrictEqual(['$.lanes[0].schemaVersion']);
  expect(paths((lane) => { lane.goal = 'x'.repeat(81); })).toStrictEqual(['$.lanes[0].goal']);
  expect(paths((lane) => { (lane.pulls as Record<string, unknown>[])[0].url = 'https://example.com/pull/1'; })).toStrictEqual(['$.lanes[0].pulls[0].url']);
  expect(paths((lane) => { (lane.pulls as Record<string, unknown>[])[0].checks = 'green'; })).toStrictEqual(['$.lanes[0].pulls[0].checks']);
  expect(paths((lane) => { (lane.writers as Record<string, unknown>[])[0].runtime = 'vm'; })).toStrictEqual(['$.lanes[0].writers[0].runtime']);
  expect(paths((lane) => { (lane.bench as Record<string, unknown>[])[0].writers = null; })).toStrictEqual(['$.lanes[0].bench[0].writers']);
  expect(paths((lane) => { lane.blockers = Array.from({ length: 6 }, () => ({ text: 'x', sinceHours: null })); })).toStrictEqual(['$.lanes[0].blockers']);
});

test('refuses a lane text that holds a private path', () => {
  const refusals = checkSnapshot(withLanes((snapshot) => { lanesOf(snapshot)[0].now = 'edit /home/agent/x now'; }));
  expect(refusals.map((refusal) => refusal.path)).toStrictEqual(['$.lanes[0].now']);
});

test('accepts a snapshot that states how many lanes were left out', () => {
  expect(checkSnapshot(withLanes((snapshot) => { snapshot.lanesLeftOut = 3; }))).toStrictEqual([]);
});

test('refuses a lanesLeftOut of zero, a fraction or a text, and names the field', () => {
  for (const value of [0, 1.5, '3']) {
    const refusals = checkSnapshot(withLanes((snapshot) => { snapshot.lanesLeftOut = value; }));
    expect(refusals.map((refusal) => refusal.path)).toStrictEqual(['$.lanesLeftOut']);
  }
});

test('accepts a snapshot of exactly 65536 bytes with lanes left out, the largest answer of the cockpit, and refuses one byte more', () => {
  const answer = withLanes((snapshot) => { snapshot.lanesLeftOut = 3; });
  const full = answer + ' '.repeat(65_536 - new TextEncoder().encode(answer).byteLength);
  expect(checkSnapshot(full)).toStrictEqual([]);
  expect(checkSnapshot(`${full} `).map((refusal) => refusal.path)).toStrictEqual(['$']);
});

type Factory = Record<string, unknown> & {
  main: Record<string, unknown>;
  envs: Record<string, unknown>;
  release: unknown;
  owner: Record<string, unknown>[];
  totals: Record<string, unknown> & { ticketsByTier: Record<string, unknown>[]; terminals: Record<string, unknown>[] };
};

function factoryPaths(mutate: (factory: Factory) => void): string[] {
  const snapshot = JSON.parse(fixture('snapshot-with-factory.json')) as { factory: Factory };
  mutate(snapshot.factory);
  return checkSnapshot(JSON.stringify(snapshot)).map((refusal) => refusal.path);
}

test('accepts the snapshot with a factory block and a factory block with nothing known', () => {
  expect(checkSnapshot(fixture('snapshot-with-factory.json'))).toStrictEqual([]);
  expect(factoryPaths((factory) => {
    Object.assign(factory, JSON.parse(fixture('factory/factory-minimal.json')) as object);
  })).toStrictEqual([]);
});

test('accepts an old full run with a new push run, and takes each completion time as a UTC time or null, never required', () => {
  expect(factoryPaths((factory) => {
    Object.assign(factory, JSON.parse(fixture('factory/factory-old-full-run.json')) as object);
  })).toStrictEqual([]);
  expect(factoryPaths((factory) => {
    Reflect.deleteProperty(factory.main, 'fullRunCompletedAt');
    Reflect.deleteProperty(factory.main, 'pushRunCompletedAt');
  })).toStrictEqual([]);
  expect(factoryPaths((factory) => {
    factory.main.fullRunCompletedAt = null;
  })).toStrictEqual([]);
  expect(factoryPaths((factory) => {
    Object.assign(factory, JSON.parse(fixture('factory/refused-factory-completed-offset.json')) as object);
  })).toStrictEqual(['$.factory.main.fullRunCompletedAt']);
  expect(factoryPaths((factory) => {
    factory.main.pushRunCompletedAt = 'yesterday';
  })).toStrictEqual(['$.factory.main.pushRunCompletedAt']);
});

test('refuses a factory block that lacks asOf or stale, and names the field', () => {
  for (const field of ['asOf', 'stale']) {
    expect(factoryPaths((factory) => { Reflect.deleteProperty(factory, field); })).toStrictEqual([`$.factory.${field}`]);
  }
});

test('refuses an unknown field in each object of a factory block', () => {
  expect(factoryPaths((factory) => { factory.colour = 'red'; })).toStrictEqual(['$.factory.colour']);
  expect(factoryPaths((factory) => { factory.main.colour = 'red'; })).toStrictEqual(['$.factory.main.colour']);
  expect(factoryPaths((factory) => { factory.envs.dev = 'up'; })).toStrictEqual(['$.factory.envs.dev']);
  expect(factoryPaths((factory) => { factory.owner[0].colour = 'red'; })).toStrictEqual(['$.factory.owner[0].colour']);
  expect(factoryPaths((factory) => { factory.totals.colour = 'red'; })).toStrictEqual(['$.factory.totals.colour']);
  expect(factoryPaths((factory) => { factory.totals.ticketsByTier[0].colour = 'red'; })).toStrictEqual(['$.factory.totals.ticketsByTier[0].colour']);
  expect(factoryPaths((factory) => { factory.totals.terminals[0].colour = 'red'; })).toStrictEqual(['$.factory.totals.terminals[0].colour']);
});

test('refuses the values of a factory block that the factory record schema refuses', () => {
  const cases: [string, (factory: Factory) => void][] = [
    ['schemaVersion', (factory) => { factory.schemaVersion = 2; }],
    ['observedAt', (factory) => { factory.observedAt = '2026-12-21T19:30:00+01:00'; }],
    ['main.state', (factory) => { factory.main.state = 'amber'; }],
    ['main.fullRun', (factory) => { factory.main.fullRun = 'run-1'; }],
    ['main.pushRun', (factory) => { factory.main.pushRun = '1'.repeat(21); }],
    ['main.fullRunUrl', (factory) => { factory.main.fullRunUrl = String(factory.main.fullRunUrl).replace('github.com', 'example.com'); }],
    ['main.pushRunUrl', (factory) => { factory.main.pushRunUrl = String(factory.main.pushRunUrl).replace('/kore/', '/other/'); }],
    ['main.fullRunUrl', (factory) => { Reflect.deleteProperty(factory.main, 'fullRunUrl'); }],
    ['main.headSha', (factory) => { factory.main.headSha = '1C0BDE3F'; }],
    ['main.checkedAt', (factory) => { factory.main.checkedAt = null; }],
    ['envs.prod', (factory) => { factory.envs.prod = 'slow'; }],
    ['release', (factory) => { factory.release = 'x'.repeat(81); }],
    ['owner', (factory) => { factory.owner = Array.from({ length: 11 }, () => ({ text: 'x', url: null })); }],
    ['owner[0].text', (factory) => { factory.owner[0].text = 'ask @someone'; }],
    ['owner[0].url', (factory) => { factory.owner[0].url = 'https://example.com/issues/1'; }],
    ['totals.openPulls', (factory) => { factory.totals.openPulls = -1; }],
    ['totals.ticketsByTier[0].tier', (factory) => { factory.totals.ticketsByTier[0].tier = 'Now 1'; }],
    ['totals.ticketsByTier', (factory) => { factory.totals.ticketsByTier = Array.from({ length: 21 }, () => ({ tier: 'now-1', open: 1 })); }],
    ['totals.terminals', (factory) => { factory.totals.terminals = Array.from({ length: 5 }, () => ({ host: 'a', live: 0, working: 0 })); }],
    ['asOf', (factory) => { factory.asOf = 'today'; }],
    ['stale', (factory) => { factory.stale = 'no'; }],
  ];
  for (const [path, mutate] of cases) {
    expect(factoryPaths(mutate), path).toStrictEqual([`$.factory.${path}`]);
  }
});

const CARD_TIME = '2026-12-16T12:05:00Z';

function platformCard(name: string, feature: string): Record<string, unknown> {
  return {
    name,
    platform: true,
    ideas: [],
    features: [
      {
        name: feature,
        group: null,
        cells: { 'kore-nonprod': { cell: 'off', since: null, reason: null } },
        asOf: CARD_TIME,
        subjectKey: `platform:flag:${feature}`,
        lastChange: null,
        aliases: [],
      },
    ],
    uptime: {
      'kore-nonprod': { state: 'unknown', lastRecord: null, strip: [], worstDay: null, deploys: null, asOf: CARD_TIME },
    },
  };
}

function servedWithCards(cardsLeftOut?: number): string {
  return changed((snapshot) => {
    const services = snapshot.services as unknown[];
    services.push(platformCard('Flagger', 'new-search'));
    services.push(platformCard('Platform as declared at commit d4e9e2cc, read 12-16 12:05Z', 'new-search'));
    if (cardsLeftOut !== undefined) snapshot.cardsLeftOut = cardsLeftOut;
  });
}

test('accepts a served answer whose platform cards have no plan, and one that shows the commit line', () => {
  expect(checkSnapshot(servedWithCards())).toStrictEqual([]);
});

test('accepts the count of cards that the cockpit left out, when it is 1 or more', () => {
  expect(checkSnapshot(servedWithCards(2))).toStrictEqual([]);
});

test('refuses a count of 0 cards left out, because the field is sent only when cards are left out', () => {
  const refusals = checkSnapshot(servedWithCards(0));

  expect(refusalsAt(refusals, '$.cardsLeftOut')).toHaveLength(1);
});

test('refuses a platform mark that is not true or false', () => {
  const refusals = checkSnapshot(
    changed((snapshot) => {
      (snapshot.services as Record<string, unknown>[])[0].platform = 'yes';
    }),
  );

  expect(refusalsAt(refusals, '$.services[0].platform')).toHaveLength(1);
});

function laneFixture(): Record<string, unknown> {
  return JSON.parse(readFileSync(join(import.meta.dirname, 'fixtures', 'lane-capabilities.json'), 'utf8')) as Record<string, unknown>;
}

function laneOf(snapshot: Record<string, unknown>, index: number): Record<string, unknown> {
  return (snapshot.products as Record<string, unknown>[])[index].lane as Record<string, unknown>;
}

function firstAgentOf(lane: Record<string, unknown>): Record<string, unknown> {
  const domain = (lane.domains as Record<string, unknown>[])[0];
  const capability = (domain.capabilities as Record<string, unknown>[])[0];
  return (capability.agents as Record<string, unknown>[])[0];
}

test('accepts the lane capabilities fixture of the frontend', () => {
  const text = readFileSync(join(import.meta.dirname, 'fixtures', 'lane-capabilities.json'), 'utf8');
  expect(checkSnapshot(text)).toStrictEqual([]);
});

test('accepts a product lane that has no domains and no unassigned group', () => {
  const copy = laneFixture();
  const lane = laneOf(copy, 1);
  delete lane.domains;
  delete lane.unassigned;
  expect(checkSnapshot(JSON.stringify(copy))).toStrictEqual([]);
});

test('refuses an agent name that holds a private path, and says so twice, in this order', () => {
  const copy = laneFixture();
  firstAgentOf(laneOf(copy, 1)).name = '/home/agent/x';
  const refusals = checkSnapshot(JSON.stringify(copy));
  expect(refusals.map((refusal) => refusal.message)).toStrictEqual([
    '$.products[1].lane.domains[0].capabilities[0].agents[0].name should be an agent name of 1 to 80 letters, digits, dots, hyphens and underscores.',
    '$.products[1].lane.domains[0].capabilities[0].agents[0].name holds a token or a private path, which the screen refuses. Remove it.',
  ]);
});

function firstCapabilityOf(lane: Record<string, unknown>): Record<string, unknown> {
  const domain = (lane.domains as Record<string, unknown>[])[0];
  return (domain.capabilities as Record<string, unknown>[])[0];
}

test('refuses a capability id that is not <domain>/<slug>, and names its path', () => {
  const copy = laneFixture();
  firstCapabilityOf(laneOf(copy, 1)).id = 'factory';
  const refusals = checkSnapshot(JSON.stringify(copy));
  expect(refusals.map((refusal) => refusal.message)).toStrictEqual([
    '$.products[1].lane.domains[0].capabilities[0].id should be a capability id, <domain>/<slug>, in lower case.',
  ]);
});

test('refuses an agent name with a run of 20 hex characters, and names its path', () => {
  const copy = laneFixture();
  firstAgentOf(laneOf(copy, 1)).name = '0123456789abcdef0123';
  const refusals = checkSnapshot(JSON.stringify(copy));
  expect(refusals.map((refusal) => refusal.message)).toStrictEqual([
    '$.products[1].lane.domains[0].capabilities[0].agents[0].name should be an agent name of 1 to 80 letters, digits, dots, hyphens and underscores.',
  ]);
});
