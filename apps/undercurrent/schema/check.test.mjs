import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { checkSnapshot, literalFor, unsupportedKeywords } from './check.mjs';

const schemaPath = new URL('./snapshot.schema.json', import.meta.url);
const fixturesDir = new URL('./fixtures/', import.meta.url);
const readmePath = new URL('./README.md', import.meta.url);

const schema = JSON.parse(readFileSync(schemaPath, 'utf8'));
const allWellText = readFixture('all-well.json');
const allWell = JSON.parse(allWellText);

const LANE_RECORD_FIELDS = ['schemaVersion', 'observedAt', 'name', 'goal', 'now', 'lastActivityAt', 'blockers', 'asks', 'pulls', 'writers', 'bench'];

const FACTORY_RECORD_FIELDS = ['schemaVersion', 'observedAt', 'main', 'envs', 'release', 'owner', 'totals'];

const LAYOUT = {
  root: ['cardsLeftOut', 'changes', 'factory', 'generatedAt', 'laneSubjects', 'laneSubjectsLeftOut', 'lanes', 'lanesLeftOut', 'mandates', 'observedAt', 'plans', 'products', 'sandboxes', 'schemaVersion', 'services'],
  mandate: ['name', 'label', 'tickets', 'openPulls', 'oldestOpenPullHours', 'lastMergedAt', 'release'],
  plan: ['service', 'purpose', 'source', 'steps'],
  planSource: ['file', 'version'],
  planStep: ['alias', 'title', 'state', 'blockedCause', 'replaces', 'subjectKey', 'lastChange', 'link', 'proofLink'],
  change: ['subjectKey', 'kind', 'before', 'after', 'observedAt'],
  service: ['name', 'domain', 'platform', 'ideas', 'features', 'uptime'],
  idea: ['title', 'flag', 'stage', 'state', 'blocked', 'moneyAsk', 'asOf', 'subjectKey', 'lastChange', 'goal', 'aliases', 'fileGone', 'replaces'],
  blocked: ['cause', 'sinceHours'],
  feature: ['name', 'group', 'cells', 'asOf', 'subjectKey', 'lastChange', 'aliases'],
  alias: ['kind', 'name'],
  cell: ['cell', 'since', 'reason'],
  uptime: ['state', 'lastRecord', 'strip', 'worstDay', 'deploys', 'asOf'],
  stripDay: ['date', 'upMinutes', 'downMinutes'],
  worstDay: ['date', 'downMinutes'],
  deploys: ['count', 'downNear'],
  product: ['slug', 'name', 'domains', 'lane'],
  productLane: ['working', 'blocked', 'spendTodayUsd', 'asOf', 'domains', 'unassigned'],
  laneDomain: ['domain', 'spendTodayUsd', 'capabilities'],
  laneCapability: ['id', 'spendTodayUsd', 'agents'],
  laneAgent: ['name', 'state'],
  laneUnassigned: ['spendTodayUsd', 'agents'],
  snapshotLane: [...LANE_RECORD_FIELDS, 'asOf', 'silent'],
  snapshotFactory: [...FACTORY_RECORD_FIELDS, 'asOf', 'stale'],
};

function readFixture(name) {
  return readFileSync(new URL(name, fixturesDir), 'utf8');
}

function allFixtureNames() {
  return readdirSync(fixturesDir).filter((name) => name.endsWith('.json')).sort();
}

function isLaneFixture(name) {
  return /^(refused-)?lane-/.test(name);
}

function fixtureNames() {
  return allFixtureNames().filter((name) => !isLaneFixture(name));
}

function changed(mutate) {
  const copy = structuredClone(allWell);
  mutate(copy);
  return JSON.stringify(copy, null, 2);
}

function firstIdea(snapshot) {
  return snapshot.services[0].ideas[0];
}

function firstCell(snapshot) {
  const [feature] = snapshot.services[0].features;
  return feature.cells[Object.keys(feature.cells)[0]];
}

function firstUptime(snapshot) {
  const envs = snapshot.services[0].uptime;
  return envs[Object.keys(envs)[0]];
}

function errorsAt(errors, pathSuffix) {
  return errors.filter((error) => error.path.endsWith(pathSuffix));
}

test('accepts the all-well fixture', () => {
  assert.deepEqual(checkSnapshot(schema, allWellText), []);
});

function oneMandate() {
  return {
    name: 'Undercurrent',
    label: 'tier:now-1',
    tickets: { closed: 12, total: 20 },
    openPulls: 2,
    oldestOpenPullHours: 30,
    lastMergedAt: '2026-12-16T08:10:00Z',
    release: { nonprodCommit: '1'.repeat(40), mainHead: '2'.repeat(40), behind: true },
  };
}

test('accepts a snapshot whose optional mandates section holds one mandate with a release', () => {
  const text = changed((snapshot) => {
    snapshot.mandates = [oneMandate()];
  });
  assert.deepEqual(checkSnapshot(schema, text), []);
});

test('refuses a mandate with a field the layout does not name, and the error names that field', () => {
  const text = changed((snapshot) => {
    snapshot.mandates = [{ ...oneMandate(), colour: 'red' }];
  });
  const errors = checkSnapshot(schema, text);
  assert.ok(errorsAt(errors, '.colour').length > 0, JSON.stringify(errors));
});

test('refuses the refused-unknown-field fixture, and the error names the unknown field', () => {
  const errors = checkSnapshot(schema, readFixture('refused-unknown-field.json'));
  const named = errorsAt(errors, '.colour');
  assert.equal(named.length, 1, `expected one error at .colour, got ${JSON.stringify(errors)}`);
  assert.match(named[0].message, /unknown field/);
  assert.match(named[0].message, /Remove it/);
});

test('accepts every fixture, except that a fixture named refused- must be refused', () => {
  for (const name of fixtureNames()) {
    const errors = checkSnapshot(schema, readFixture(name));
    if (name.startsWith('refused-')) {
      assert.ok(errors.length > 0, `${name} was accepted`);
    } else {
      assert.deepEqual(errors, [], `${name} was refused`);
    }
  }
});

test('refuses a text field of 81 characters and accepts one of 80', () => {
  const titled = (length) => changed((snapshot) => {
    firstIdea(snapshot).title = 'x'.repeat(length);
  });
  assert.deepEqual(checkSnapshot(schema, titled(80)), []);
  assert.equal(errorsAt(checkSnapshot(schema, titled(81)), '.title').length, 1);
});

test('refuses a document over 64 KiB and accepts one of exactly 64 KiB', () => {
  const cap = 64 * 1024;
  const padded = (bytes) => allWellText + ' '.repeat(bytes - Buffer.byteLength(allWellText));
  assert.deepEqual(checkSnapshot(schema, padded(cap)), []);
  assert.deepEqual(checkSnapshot(schema, padded(cap + 1)).map((error) => error.message), [
    'The document is 65537 bytes, over the 65536-byte cap (64 KiB). Remove what the layout does not need.',
  ]);
});

test('refuses a date that the calendar does not have, such as the thirtieth of February', () => {
  const errors = checkSnapshot(schema, changed((snapshot) => {
    firstCell(snapshot).since = '2026-02-30';
  }));
  assert.equal(errorsAt(errors, '.since').length, 1);
});

test('refuses a stage outside refine, approved, building, merged and outcome', () => {
  const errors = checkSnapshot(schema, changed((snapshot) => {
    firstIdea(snapshot).stage = 'done';
  }));
  assert.equal(errorsAt(errors, '.stage').length, 1);
});

test('refuses an idea state outside the six idea states', () => {
  const errors = checkSnapshot(schema, changed((snapshot) => {
    firstIdea(snapshot).state = 'shipped';
  }));
  assert.equal(errorsAt(errors, '.state').length, 1);
});

test('refuses a cell word outside blank, off, ready, active and not-proven', () => {
  const errors = checkSnapshot(schema, changed((snapshot) => {
    firstCell(snapshot).cell = 'enabled';
  }));
  assert.equal(errorsAt(errors, '.cell').length, 1);
});

test('refuses an uptime state outside up, down, unknown and not-measured', () => {
  const errors = checkSnapshot(schema, changed((snapshot) => {
    firstUptime(snapshot).state = 'degraded';
  }));
  assert.equal(errorsAt(errors, '.state').length, 1);
});

test('refuses an idea that omits a field of the layout', () => {
  const errors = checkSnapshot(schema, changed((snapshot) => {
    delete firstIdea(snapshot).asOf;
  }));
  assert.ok(errors.some((error) => error.path.endsWith('.ideas[0]') && error.message.includes('asOf is required')));
});

const IDEA_PER_ITEM_FIELDS = ['subjectKey', 'lastChange', 'goal', 'aliases', 'fileGone', 'replaces'];
const FEATURE_PER_ITEM_FIELDS = ['subjectKey', 'lastChange', 'aliases'];

test('refuses an idea that lacks any one of the six per-item fields', () => {
  for (const field of IDEA_PER_ITEM_FIELDS) {
    const errors = checkSnapshot(schema, changed((snapshot) => {
      delete firstIdea(snapshot)[field];
    }));
    assert.ok(
      errors.some((error) => error.path.endsWith('.ideas[0]') && error.message.includes(`${field} is required`)),
      `an idea without ${field} was accepted`,
    );
  }
});

test('refuses a feature that lacks subjectKey, lastChange or aliases', () => {
  for (const field of FEATURE_PER_ITEM_FIELDS) {
    const errors = checkSnapshot(schema, changed((snapshot) => {
      delete snapshot.services[0].features[0][field];
    }));
    assert.ok(
      errors.some((error) => error.path.endsWith('.features[0]') && error.message.includes(`${field} is required`)),
      `a feature without ${field} was accepted`,
    );
  }
});

test('accepts a lastChange in ISO 8601 UTC and null, and refuses a time with an offset', () => {
  const withLastChange = (value) => changed((snapshot) => {
    firstIdea(snapshot).lastChange = value;
  });
  assert.deepEqual(checkSnapshot(schema, withLastChange('2026-12-16T08:55:00Z')), []);
  assert.deepEqual(checkSnapshot(schema, withLastChange(null)), []);
  assert.equal(errorsAt(checkSnapshot(schema, withLastChange('2026-12-16T08:55:00+01:00')), '.lastChange').length, 1);
});

test('refuses a goal of 81 characters and accepts one of 80', () => {
  const withGoal = (length) => changed((snapshot) => {
    firstIdea(snapshot).goal = 'g'.repeat(length);
  });
  assert.deepEqual(checkSnapshot(schema, withGoal(80)), []);
  assert.equal(errorsAt(checkSnapshot(schema, withGoal(81)), '.goal').length, 1);
});

test('refuses an alias kind outside ideafile, planfile, flagname, ticket and title', () => {
  const errors = checkSnapshot(schema, changed((snapshot) => {
    firstIdea(snapshot).aliases = [{ kind: 'slug', name: 'read-the-snapshot-schema' }];
  }));
  assert.equal(errorsAt(errors, '.kind').length, 1);
});

test('refuses an alias with a field outside kind and name', () => {
  const errors = checkSnapshot(schema, changed((snapshot) => {
    firstIdea(snapshot).aliases = [{ kind: 'ticket', name: '#5808', subjectKey: 'undercurrent:idea:x' }];
  }));
  assert.ok(errors.some((error) => error.message.includes('.subjectKey is an unknown field')));
});

test('refuses fileGone that is not a boolean', () => {
  const errors = checkSnapshot(schema, changed((snapshot) => {
    firstIdea(snapshot).fileGone = 'yes';
  }));
  const [error] = errorsAt(errors, '.fileGone');
  assert.ok(error && /should be boolean/.test(error.message), `expected a boolean refusal, got ${JSON.stringify(errors)}`);
});

test('accepts replaces as null or a list of aliases, and refuses a plain text', () => {
  const withReplaces = (value) => changed((snapshot) => {
    firstIdea(snapshot).replaces = value;
  });
  assert.deepEqual(checkSnapshot(schema, withReplaces(null)), []);
  assert.deepEqual(checkSnapshot(schema, withReplaces([{ kind: 'ideafile', name: '0250' }])), []);
  assert.equal(errorsAt(checkSnapshot(schema, withReplaces('0250')), '.replaces').length, 1);
});

test('refuses a null where only the nullable fields take null', () => {
  const errors = checkSnapshot(schema, changed((snapshot) => {
    snapshot.services[0].name = null;
  }));
  assert.equal(errorsAt(errors, '.name').length, 1);
});

test('states each field of the layout, and no other field', () => {
  assert.deepEqual(Object.keys(schema.properties).sort(), [...LAYOUT.root].sort(), 'root fields differ from the layout');
  for (const [definition, fields] of Object.entries(LAYOUT)) {
    if (definition === 'root') continue;
    const stated = Object.keys(schema.$defs[definition].properties).sort();
    assert.deepEqual(stated, [...fields].sort(), `${definition} fields differ from the layout`);
  }
});

test('uses only the keywords that the checker reads', () => {
  assert.deepEqual(unsupportedKeywords(schema), []);
});

const STATE_FIXTURES = ['prod-down.json', 'stale-source.json', 'missing-data.json', 'not-measured.json'];
const PROMISED_MINUTES = { idea: 15, uptime: 3 };

function fixtureSnapshot(name) {
  return JSON.parse(readFixture(name));
}

function minutesBetween(later, earlier) {
  return (Date.parse(later) - Date.parse(earlier)) / 60_000;
}

test('has a fixture for prod down, a stale source, missing data and not measured', () => {
  const present = fixtureNames();
  for (const name of STATE_FIXTURES) {
    assert.ok(present.includes(name), `schema/fixtures/${name} does not exist`);
  }
});

test('accepts the prod-down, stale-source, missing-data and not-measured fixtures', () => {
  for (const name of STATE_FIXTURES) {
    assert.deepEqual(checkSnapshot(schema, readFixture(name)), [], `${name} was refused`);
  }
});

test('shows prod down now in the prod-down fixture, with a last record inside the uptime promise', () => {
  const snapshot = fixtureSnapshot('prod-down.json');
  const prod = snapshot.services[0].uptime['kore-prod'];
  assert.equal(prod.state, 'down');
  assert.notEqual(prod.lastRecord, null, 'prod is down with no last record, so the screen cannot say how fresh the reading is');
  assert.ok(
    minutesBetween(snapshot.generatedAt, prod.lastRecord) <= PROMISED_MINUTES.uptime,
    `the last record of prod is older than the ${PROMISED_MINUTES.uptime}-minute uptime promise`,
  );
});

test('shows a stale source in the stale-source fixture, with an idea asOf older than twice its promise', () => {
  const snapshot = fixtureSnapshot('stale-source.json');
  const ageMinutes = minutesBetween(snapshot.generatedAt, firstIdea(snapshot).asOf);
  assert.ok(
    ageMinutes > 2 * PROMISED_MINUTES.idea,
    `the idea asOf is ${ageMinutes} minutes old, which is not over twice the ${PROMISED_MINUTES.idea}-minute promise`,
  );
});

test('shows missing data as a null last record and an unknown state in the missing-data fixture', () => {
  const prod = fixtureSnapshot('missing-data.json').services[0].uptime['kore-prod'];
  assert.equal(prod.state, 'unknown');
  assert.equal(prod.lastRecord, null);
});

test('shows not measured with no last record and no strip in the not-measured fixture', () => {
  const nonprod = fixtureSnapshot('not-measured.json').services[0].uptime['kore-nonprod'];
  assert.equal(nonprod.state, 'not-measured');
  assert.equal(nonprod.lastRecord, null);
  assert.deepEqual(nonprod.strip, []);
});

test('documents each fixture by name, and says which are refused', () => {
  const readme = readFileSync(readmePath, 'utf8');
  for (const name of allFixtureNames()) {
    assert.ok(readme.includes(name), `README does not name ${name}`);
  }
  assert.match(readme, /refused/);
});

const PLAN_FIXTURES = ['plan-undercurrent.json', 'plan-delivery-probe.json'];

test('has a plan fixture for undercurrent and one for delivery-probe', () => {
  const present = fixtureNames();
  for (const name of PLAN_FIXTURES) {
    assert.ok(present.includes(name), `schema/fixtures/${name} does not exist`);
  }
});

test('accepts the plan fixtures of undercurrent and delivery-probe', () => {
  for (const name of PLAN_FIXTURES) {
    assert.deepEqual(checkSnapshot(schema, readFixture(name)), [], `${name} was refused`);
  }
});

test('shows the undercurrent plan with eleven steps, step 0 now, step 1 next and the rest later', () => {
  const [plan] = fixtureSnapshot('plan-undercurrent.json').plans;
  assert.equal(plan.service, 'undercurrent');
  assert.equal(plan.steps.length, 11);
  assert.equal(plan.steps[0].state, 'now');
  assert.equal(plan.steps[1].state, 'next');
  for (const step of plan.steps.slice(2)) {
    assert.equal(step.state, 'later', `step ${step.alias} is ${step.state}, not later`);
  }
});

test('shows the delivery-probe plan with the probe added, the probe run now and the proof on prod next', () => {
  const [plan] = fixtureSnapshot('plan-delivery-probe.json').plans;
  assert.deepEqual(plan.steps.map((step) => [step.title, step.state]), [
    ['Add the probe', 'done'],
    ['Run the probe', 'now'],
    ['Prove it on prod', 'next'],
  ]);
});

test('gives each plan step a subject key of its service, the planstep kind and its step number', () => {
  for (const name of PLAN_FIXTURES) {
    const [plan] = fixtureSnapshot(name).plans;
    plan.steps.forEach((step, index) => {
      const number = String(index).padStart(2, '0');
      assert.equal(step.subjectKey, `${plan.service}:planstep:01HZZZZZZZZZZZZZZZZZZZZZ${number}`);
    });
  }
});

test('accepts a blocked plan step with the blocked-by links unknown cause', () => {
  const snapshot = fixtureSnapshot('plan-undercurrent.json');
  snapshot.plans[0].steps[0].state = 'blocked';
  snapshot.plans[0].steps[0].blockedCause = 'blocked-by links unknown';
  assert.deepEqual(checkSnapshot(schema, JSON.stringify(snapshot)), []);
});

test('keeps lastChange null on every plan step, and blockedCause null on every step that is not blocked', () => {
  for (const name of PLAN_FIXTURES) {
    const [plan] = fixtureSnapshot(name).plans;
    for (const step of plan.steps) {
      assert.equal(step.lastChange, null, `${step.alias} has a lastChange`);
      if (step.state !== 'blocked') {
        assert.equal(step.blockedCause, null, `${step.alias} has a blockedCause but is not blocked`);
      }
    }
  }
});

function examplePlan() {
  return {
    service: 'undercurrent',
    purpose: 'Build the cockpit',
    source: { file: 'infra/plans/24-undercurrent-cockpit.md', version: '1' },
    steps: [
      {
        alias: '5820',
        title: 'Add the plans block to the snapshot schema',
        state: 'now',
        blockedCause: null,
        replaces: null,
        subjectKey: 'undercurrent:planstep:01JZ8Q3K5M7N9P2R4T6V8W0X5D',
        lastChange: null,
        link: null,
        proofLink: null,
      },
    ],
  };
}

function exampleChange(overrides = {}) {
  return {
    subjectKey: 'undercurrent:idea:01JZ8Q3K5M7N9P2R4T6V8W0X2A',
    kind: 'stateChanged',
    before: 'queued',
    after: 'building',
    observedAt: '2026-12-16T08:40:00Z',
    ...overrides,
  };
}

function withPlansAndChanges(mutate) {
  return changed((snapshot) => {
    snapshot.plans = [examplePlan()];
    snapshot.changes = [exampleChange()];
    mutate?.(snapshot);
  });
}

test('accepts a plan whose steps carry the nine step fields', () => {
  assert.deepEqual(checkSnapshot(schema, withPlansAndChanges()), []);
});

test('refuses a plan step that lacks one of its nine fields, including link and proofLink', () => {
  for (const field of LAYOUT.planStep) {
    const errors = checkSnapshot(schema, withPlansAndChanges((snapshot) => {
      delete snapshot.plans[0].steps[0][field];
    }));
    assert.ok(
      errors.some((error) => error.path.endsWith('.plans[0].steps[0]') && error.message.includes(`${field} is required`)),
      `a plan step without ${field} was accepted`,
    );
  }
});

test('refuses a plan step that keeps a dropped field such as asOf', () => {
  const errors = checkSnapshot(schema, withPlansAndChanges((snapshot) => {
    snapshot.plans[0].steps[0].asOf = '2026-12-16T08:55:00Z';
  }));
  assert.ok(errors.some((error) => error.path.endsWith('.steps[0].asOf') && /unknown field/.test(error.message)));
});

test('refuses a plan step state outside done, now, blocked, next and later', () => {
  const errors = checkSnapshot(schema, withPlansAndChanges((snapshot) => {
    snapshot.plans[0].steps[0].state = 'started';
  }));
  assert.equal(errorsAt(errors, '.state').length, 1);
});

test('accepts a change record of the five fields, with before and after null where nothing applies', () => {
  const changes = [
    exampleChange(),
    exampleChange({ kind: 'created', before: null, after: 'queued' }),
  ];
  assert.deepEqual(checkSnapshot(schema, changed((snapshot) => {
    snapshot.changes = changes;
  })), []);
});

test('refuses a change record that carries a field outside its five', () => {
  const errors = checkSnapshot(schema, changed((snapshot) => {
    snapshot.changes = [exampleChange({ note: 'moved' })];
  }));
  assert.ok(errors.some((error) => error.path.endsWith('.changes[0].note') && /unknown field/.test(error.message)));
});

test('refuses a change kind outside created, changed, stateChanged, dropped and replaced', () => {
  const errors = checkSnapshot(schema, changed((snapshot) => {
    snapshot.changes = [exampleChange({ kind: 'renamed' })];
  }));
  assert.equal(errorsAt(errors, '.kind').length, 1);
});

test('gives every fixture schemaVersion 1 and an observedAt equal to its generatedAt', () => {
  for (const name of fixtureNames()) {
    const snapshot = fixtureSnapshot(name);
    assert.equal(snapshot.schemaVersion, 1, `${name} does not have schemaVersion 1`);
    assert.equal(snapshot.observedAt, snapshot.generatedAt, `${name} has an observedAt that differs from its generatedAt`);
  }
});

test('leaves plans empty in every fixture except the two plan fixtures, and changes empty in every fixture', () => {
  for (const name of fixtureNames()) {
    const snapshot = fixtureSnapshot(name);
    if (!PLAN_FIXTURES.includes(name)) {
      assert.deepEqual(snapshot.plans, [], `${name} has plans`);
    }
    assert.deepEqual(snapshot.changes, [], `${name} has changes`);
  }
});

test('refuses a post that lacks schemaVersion or observedAt, and names the missing field', () => {
  for (const field of ['schemaVersion', 'observedAt']) {
    const errors = checkSnapshot(schema, changed((snapshot) => {
      delete snapshot[field];
    }));
    assert.ok(
      errors.some((error) => error.path === '$' && error.message.includes(`${field} is required`)),
      `a post without ${field} was accepted`,
    );
  }
});

test('refuses a post that lacks plans or changes, and names the missing field', () => {
  for (const field of ['plans', 'changes']) {
    const errors = checkSnapshot(schema, changed((snapshot) => {
      delete snapshot[field];
    }));
    assert.ok(
      errors.some((error) => error.path === '$' && error.message.includes(`${field} is required`)),
      `a post without ${field} was accepted`,
    );
  }
});

test('refuses a schemaVersion other than the integer 1', () => {
  const errors = checkSnapshot(schema, changed((snapshot) => {
    snapshot.schemaVersion = 2;
  }));
  assert.ok(errors.some((error) => error.path === '$.schemaVersion' && /not one of 1/.test(error.message)));
});

test('refuses an observedAt with an offset, and accepts one in UTC', () => {
  const withObservedAt = (value) => changed((snapshot) => {
    snapshot.observedAt = value;
  });
  assert.deepEqual(checkSnapshot(schema, withObservedAt('2026-12-16T09:00:00Z')), []);
  assert.ok(
    checkSnapshot(schema, withObservedAt('2026-12-16T10:00:00+01:00'))
      .some((error) => error.path === '$.observedAt' && /does not match/.test(error.message)),
  );
});

function withStepLinks(link, proofLink) {
  return withPlansAndChanges((snapshot) => {
    snapshot.plans[0].steps[0].link = link;
    snapshot.plans[0].steps[0].proofLink = proofLink;
  });
}

test('accepts a plan step whose link and proofLink are GitHub issue or pull URLs, or null', () => {
  const issue = 'https://github.com/corekraft/kore/issues/5820';
  const pull = 'https://github.com/corekraft/undercurrent/pull/65';
  assert.deepEqual(checkSnapshot(schema, withStepLinks(issue, pull)), []);
  assert.deepEqual(checkSnapshot(schema, withStepLinks(null, null)), []);
});

test('refuses a plan step link that is not a GitHub issue or pull URL, in link and in proofLink', () => {
  for (const field of ['link', 'proofLink']) {
    for (const value of ['https://example.com/corekraft/kore/issues/5820', 'https://github.com/corekraft/kore/tree/main']) {
      const errors = checkSnapshot(schema, withPlansAndChanges((snapshot) => {
        snapshot.plans[0].steps[0][field] = value;
      }));
      assert.ok(
        errors.some((error) => error.path.endsWith(`.steps[0].${field}`) && /does not match/.test(error.message)),
        `a plan step ${field} of ${value} was accepted`,
      );
    }
  }
});

test('refuses a plan step link or proofLink longer than 80 characters', () => {
  const long = `https://github.com/corekraft/kore/issues/${'1'.repeat(70)}`;
  assert.ok(long.length > 80);
  for (const field of ['link', 'proofLink']) {
    const errors = checkSnapshot(schema, withPlansAndChanges((snapshot) => {
      snapshot.plans[0].steps[0][field] = long;
    }));
    const overLimit = errorsAt(errors, `.steps[0].${field}`).filter((error) => /over the 80-character limit/.test(error.message));
    assert.equal(overLimit.length, 1, `a ${field} of ${long.length} characters was accepted`);
  }
});

function oneProduct(overrides = {}) {
  return {
    slug: 'flagger',
    name: 'Flagger',
    domains: ['app-flags'],
    lane: { working: 4, blocked: 1, spendTodayUsd: 12.4, asOf: '2026-12-16T08:55:00Z' },
    ...overrides,
  };
}

test('accepts products with a lane, with a null lane and with a null spend, and a service domain', () => {
  const text = changed((snapshot) => {
    snapshot.products = [
      oneProduct(),
      oneProduct({ slug: 'undercurrent', name: 'Undercurrent', lane: null }),
      oneProduct({ slug: 'delivery-probe', name: 'Delivery probe', lane: { working: 0, blocked: 0, spendTodayUsd: null, asOf: '2026-12-16T08:55:00Z' } }),
    ];
    snapshot.services[0].domain = 'undercurrent';
  });
  assert.deepEqual(checkSnapshot(schema, text), []);
});

test('refuses a product name that holds a slash', () => {
  const text = changed((snapshot) => {
    snapshot.products = [oneProduct({ name: '/home/agent' })];
  });
  const errors = errorsAt(checkSnapshot(schema, text), '.products[0].name');
  assert.equal(errors.length, 1, JSON.stringify(errors));
  assert.match(errors[0].message, /does not match \^\[\^\/\]\+\$/);
});

test('refuses a service domain that is not a slug', () => {
  const text = changed((snapshot) => {
    snapshot.services[0].domain = 'Not A Slug';
  });
  const errors = errorsAt(checkSnapshot(schema, text), '.domain');
  assert.equal(errors.length, 1, JSON.stringify(errors));
  assert.match(errors[0].message, /does not match/);
});

test('refuses a product field outside its four', () => {
  const text = changed((snapshot) => {
    snapshot.products = [oneProduct({ colour: 'red' })];
  });
  const errors = errorsAt(checkSnapshot(schema, text), '.products[0].colour');
  assert.equal(errors.length, 1, JSON.stringify(errors));
  assert.match(errors[0].message, /unknown field/);
});

test('refuses a negative spend', () => {
  const text = changed((snapshot) => {
    snapshot.products = [oneProduct({ lane: { working: 4, blocked: 1, spendTodayUsd: -1, asOf: '2026-12-16T08:55:00Z' } })];
  });
  assert.equal(errorsAt(checkSnapshot(schema, text), '.spendTodayUsd').length, 1);
});

test('accepts each fixture of fixtures/lane, and refuses each one named refused-', () => {
  const names = readdirSync(new URL('lane/', fixturesDir)).filter((name) => name.endsWith('.json')).sort();
  for (const name of names) {
    const errors = checkSnapshot(schema, readFixture(`lane/${name}`));
    if (name.startsWith('refused-')) {
      assert.ok(errors.length > 0, `${name} was accepted`);
    } else {
      assert.deepEqual(errors, [], `${name} was refused`);
    }
  }
});

test('refuses an agent name with a path', () => {
  const errors = checkSnapshot(schema, readFixture('lane/refused-lane-agent-name.json'));
  assert.deepEqual(errors, [{
    path: '$.products[0].lane.domains[0].capabilities[0].agents[0].name',
    message: '$.products[0].lane.domains[0].capabilities[0].agents[0].name does not match ^(?![A-Za-z0-9._-]*(ghp_|github_pat_|[0-9a-f]{20}))[A-Za-z0-9][A-Za-z0-9._-]*$.',
  }]);
});

test('refuses an agent name with a token fragment or long hex', () => {
  for (const name of ['refused-lane-agent-name-token.json', 'refused-lane-agent-name-hex.json']) {
    const errors = checkSnapshot(schema, readFixture(`lane/${name}`));
    assert.equal(errors.length, 1, `${name}: ${JSON.stringify(errors)}`);
    assert.equal(errors[0].path, '$.products[0].lane.domains[0].capabilities[0].agents[0].name');
    assert.match(errors[0].message, /does not match/);
  }
});

test('refuses a capability id with an underscore or a 20-hex run', () => {
  for (const name of ['refused-lane-capability-id-token.json', 'refused-lane-capability-id-hex.json']) {
    const errors = checkSnapshot(schema, readFixture(`lane/${name}`));
    assert.equal(errors.length, 1, `${name}: ${JSON.stringify(errors)}`);
    assert.equal(errors[0].path, '$.products[0].lane.domains[0].capabilities[0].id');
    assert.match(errors[0].message, /does not match/);
  }
});

test('refuses a capability id outside its lane domain', () => {
  const errors = checkSnapshot(schema, readFixture('lane/refused-lane-capability-domain.json'));
  assert.deepEqual(errors, [{
    path: '$.products[0].lane.domains[0].capabilities[0].id',
    message: '$.products[0].lane.domains[0].capabilities[0].id the capability id must start with the domain of its lane and a slash.',
  }]);
});

test('accepts a lane with no domains part and no unassigned part', () => {
  const snapshot = JSON.parse(readFixture('lane/lane-capabilities.json'));
  delete snapshot.products[0].lane.domains;
  delete snapshot.products[0].lane.unassigned;
  assert.deepEqual(checkSnapshot(schema, JSON.stringify(snapshot)), []);
});

const lanePath = new URL('./lane-record.schema.json', import.meta.url);
const laneSchema = JSON.parse(readFileSync(lanePath, 'utf8'));
const laneText = readFixture('lanes/lane-agent-runtime.json');
const laneRecord = JSON.parse(laneText);

const LANE_LAYOUT = {
  root: ['schemaVersion', 'observedAt', 'name', 'goal', 'now', 'lastActivityAt', 'blockers', 'asks', 'pulls', 'writers', 'bench'],
  blocker: ['text', 'sinceHours'],
  ask: ['text', 'to'],
  pull: ['title', 'url', 'checks', 'waitingOn'],
  writer: ['name', 'runtime', 'state', 'startedAt', 'startMs', 'memoryMb', 'outcome'],
  benchRow: ['row', 'writers', 'startMs', 'memoryMb', 'outcome'],
};

function laneErrors(mutate) {
  const copy = structuredClone(laneRecord);
  mutate(copy);
  return checkSnapshot(laneSchema, JSON.stringify(copy, null, 2));
}

test('accepts the lane fixtures, and refuses each fixture named refused-lane-', () => {
  const names = readdirSync(new URL('lanes/', fixturesDir)).filter((name) => name.endsWith('.json') && isLaneFixture(name)).sort().map((name) => `lanes/${name}`);
  for (const name of ['lanes/lane-agent-runtime.json', 'lanes/lane-minimal.json', 'lanes/refused-lane-path.json', 'lanes/refused-lane-unknown-field.json', 'lanes/refused-lane-long-text.json']) {
    assert.ok(names.includes(name), `${name} is missing`);
  }
  for (const name of names) {
    const errors = checkSnapshot(laneSchema, readFixture(name));
    if (name.startsWith('lanes/refused-')) {
      assert.ok(errors.length > 0, `${name} was accepted`);
    } else {
      assert.deepEqual(errors, [], `${name} was refused`);
    }
  }
});

test('shows one blocker, one ask, two pulls, two writers and two bench rows in the agent-runtime fixture', () => {
  assert.equal(laneRecord.blockers.length, 1);
  assert.equal(laneRecord.asks.length, 1);
  assert.equal(laneRecord.pulls.length, 2);
  assert.equal(laneRecord.writers.length, 2);
  assert.equal(laneRecord.bench.length, 2);
});

test('shows empty lists in the minimal lane fixture', () => {
  const minimal = JSON.parse(readFixture('lanes/lane-minimal.json'));
  for (const list of ['blockers', 'asks', 'pulls', 'writers', 'bench']) {
    assert.deepEqual(minimal[list], [], `${list} is not empty`);
  }
});

test('names the field in each refused lane fixture', () => {
  const path = checkSnapshot(laneSchema, readFixture('lanes/refused-lane-path.json'));
  assert.equal(errorsAt(path, '.now').length, 1, JSON.stringify(path));
  assert.equal(path.length, 1, JSON.stringify(path));
  assert.match(path[0].message, /does not match/);
  const unknown = checkSnapshot(laneSchema, readFixture('lanes/refused-lane-unknown-field.json'));
  assert.equal(unknown.length, 1, JSON.stringify(unknown));
  assert.match(unknown[0].message, /unknown field/);
  assert.match(unknown[0].message, /schema\/lane-record\.schema\.json/);
  const long = checkSnapshot(laneSchema, readFixture('lanes/refused-lane-long-text.json'));
  assert.equal(long.length, 1, JSON.stringify(long));
  assert.match(long[0].message, /81 characters, over the 80-character limit/);
  assert.equal(JSON.parse(readFixture('lanes/refused-lane-long-text.json')).goal.length, 81);
  assert.equal(errorsAt(long, '.goal').length, 1);
});

test('states each field of the lane layout, and no other field', () => {
  assert.deepEqual(Object.keys(laneSchema.properties).sort(), [...LANE_LAYOUT.root].sort());
  assert.deepEqual([...laneSchema.required].sort(), [...LANE_LAYOUT.root].sort());
  for (const [definition, fields] of Object.entries(LANE_LAYOUT)) {
    if (definition === 'root') continue;
    assert.deepEqual(Object.keys(laneSchema.$defs[definition].properties).sort(), [...fields].sort(), `${definition} differs`);
    assert.deepEqual([...laneSchema.$defs[definition].required].sort(), [...fields].sort(), `${definition} required differs`);
  }
});

test('reads the lane schema with only the keywords that the checker reads', () => {
  assert.deepEqual(unsupportedKeywords(laneSchema), []);
});

test('caps a lane record at 16 KiB, and names 16 KiB in the refusal', () => {
  assert.equal(laneSchema['x-maxFileBytes'], 16384);
  const errors = checkSnapshot(laneSchema, `${laneText}${' '.repeat(16385)}`);
  assert.equal(errors.length, 1);
  assert.match(errors[0].message, /16 KiB/);
  assert.doesNotMatch(errors[0].message, /64 KiB/);
});

test('refuses a text field of 81 characters and accepts one of 80, in each text field', () => {
  const places = [
    ['.goal', (r, v) => { r.goal = v; }],
    ['.now', (r, v) => { r.now = v; }],
    ['.blockers[0].text', (r, v) => { r.blockers[0].text = v; }],
    ['.asks[0].text', (r, v) => { r.asks[0].text = v; }],
    ['.pulls[0].title', (r, v) => { r.pulls[0].title = v; }],
    ['.bench[0].row', (r, v) => { r.bench[0].row = v; }],
    ['.bench[0].outcome', (r, v) => { r.bench[0].outcome = v; }],
  ];
  for (const [suffix, set] of places) {
    assert.deepEqual(laneErrors((r) => set(r, 'x'.repeat(80))), [], `${suffix} of 80 was refused`);
    const errors = errorsAt(laneErrors((r) => set(r, 'x'.repeat(81))), suffix);
    assert.equal(errors.length, 1, `${suffix} of 81 was accepted`);
    assert.match(errors[0].message, /over the 80-character limit/);
  }
});

test('refuses a text field that holds a redaction string, in each text field', () => {
  const strings = ['ghp_', 'github_pat_', '-----BEGIN', '/home/agent/x', '/Users/agent/x', '~/x'];
  const places = [
    ['.goal', (r, v) => { r.goal = v; }],
    ['.now', (r, v) => { r.now = v; }],
    ['.blockers[0].text', (r, v) => { r.blockers[0].text = v; }],
    ['.asks[0].text', (r, v) => { r.asks[0].text = v; }],
    ['.pulls[0].title', (r, v) => { r.pulls[0].title = v; }],
    ['.bench[0].row', (r, v) => { r.bench[0].row = v; }],
    ['.bench[0].outcome', (r, v) => { r.bench[0].outcome = v; }],
  ];
  for (const text of strings) {
    for (const [suffix, set] of places) {
      assert.equal(errorsAt(laneErrors((r) => set(r, `see ${text} here`)), suffix).length, 1, `${suffix} with ${text} was accepted`);
    }
  }
});

test('accepts a text field that holds a slash or a tilde outside the redaction strings', () => {
  assert.deepEqual(laneErrors((r) => { r.now = 'merge a/b and fix ~3 rows, then /homepage'; }), []);
});

test('refuses a list over its cap and accepts one at its cap', () => {
  const caps = { blockers: 5, asks: 5, pulls: 10, writers: 10, bench: 20 };
  for (const [list, cap] of Object.entries(caps)) {
    const fill = (count) => (r) => { r[list] = Array.from({ length: count }, () => structuredClone(laneRecord[list][0])); };
    assert.deepEqual(laneErrors(fill(cap)), [], `${list} at ${cap} was refused`);
    const errors = errorsAt(laneErrors(fill(cap + 1)), `.${list}`);
    assert.equal(errors.length, 1, `${list} at ${cap + 1} was accepted`);
    assert.match(errors[0].message, new RegExp(`over the ${cap}-item limit`));
  }
});

test('refuses an unknown field at the root and in each list item, and names it', () => {
  assert.equal(errorsAt(laneErrors((r) => { r.colour = 'red'; }), '.colour').length, 1);
  for (const list of ['blockers', 'asks', 'pulls', 'writers', 'bench']) {
    const errors = laneErrors((r) => { r[list][0].colour = 'red'; });
    assert.equal(errorsAt(errors, `.${list}[0].colour`).length, 1, `${list} accepted colour`);
  }
});

test('refuses a lane record that lacks any field of the layout, and names it', () => {
  for (const field of LANE_LAYOUT.root) {
    const errors = laneErrors((r) => { delete r[field]; });
    assert.ok(errors.some((error) => error.message.startsWith(`${field} is required`)), `${field} may be omitted`);
  }
});

test('accepts a pull URL of corekraft/kore and refuses any other pull URL', () => {
  assert.deepEqual(laneErrors((r) => { r.pulls[0].url = 'https://github.com/corekraft/kore/pull/8133'; }), []);
  for (const url of [
    'https://github.com/corekraft/kore/issues/8133',
    'https://github.com/corekraft/other/pull/8133',
    'https://github.com/other/kore/pull/8133',
    'http://github.com/corekraft/kore/pull/8133',
    'https://github.com/corekraft/kore/pull/8133/files',
    'https://github.com/corekraft/kore/pull/',
    'https://example.com/corekraft/kore/pull/8133',
    'https://github.com/corekraft/kore/pull/8133?x=1',
  ]) {
    assert.equal(errorsAt(laneErrors((r) => { r.pulls[0].url = url; }), '.pulls[0].url').length, 1, `${url} was accepted`);
  }
});

test('accepts a slug name and refuses a name outside ^[a-z0-9-]{1,40}$', () => {
  for (const name of ['agent-runtime', 'a', '0', 'x'.repeat(40)]) {
    assert.deepEqual(laneErrors((r) => { r.name = name; }), [], `${name} was refused`);
  }
  for (const name of ['', 'Agent', 'agent_runtime', 'agent runtime', 'x'.repeat(41), '/home/agent/x', 'a/b']) {
    assert.ok(errorsAt(laneErrors((r) => { r.name = name; }), '.name').length >= 1, `${JSON.stringify(name)} was accepted`);
  }
});

test('holds the slug pattern on the ask target, the pull waitingOn and the writer name', () => {
  for (const [suffix, set] of [
    ['.asks[0].to', (r, v) => { r.asks[0].to = v; }],
    ['.pulls[0].waitingOn', (r, v) => { r.pulls[0].waitingOn = v; }],
    ['.writers[0].name', (r, v) => { r.writers[0].name = v; }],
  ]) {
    assert.deepEqual(laneErrors((r) => set(r, 'owner-main')), [], `${suffix} slug was refused`);
    assert.equal(errorsAt(laneErrors((r) => set(r, 'Owner Main')), suffix).length, 1, `${suffix} accepted a non-slug`);
  }
  assert.deepEqual(laneErrors((r) => { r.pulls[0].waitingOn = null; }), []);
  assert.equal(errorsAt(laneErrors((r) => { r.asks[0].to = null; }), '.asks[0].to').length, 1);
});

test('takes only the listed words for checks, runtime, writer state and writer outcome', () => {
  const words = {
    '.pulls[0].checks': [(r, v) => { r.pulls[0].checks = v; }, ['passing', 'failing', 'running', 'none']],
    '.writers[0].runtime': [(r, v) => { r.writers[0].runtime = v; }, ['host', 'sandbox']],
    '.writers[0].state': [(r, v) => { r.writers[0].state = v; }, ['working', 'done', 'failed', 'stopped']],
    '.writers[0].outcome': [(r, v) => { r.writers[0].outcome = v; }, ['none', 'merged', 'sent-back', 'failed']],
  };
  for (const [suffix, [set, allowed]] of Object.entries(words)) {
    for (const word of allowed) assert.deepEqual(laneErrors((r) => set(r, word)), [], `${suffix} ${word} was refused`);
    assert.equal(errorsAt(laneErrors((r) => set(r, 'green')), suffix).length, 1, `${suffix} accepted green`);
  }
});

test('takes a whole number or null for sinceHours, startMs and memoryMb, and refuses a negative, a fraction or a string', () => {
  const places = [
    ['.blockers[0].sinceHours', (r, v) => { r.blockers[0].sinceHours = v; }],
    ['.writers[0].startMs', (r, v) => { r.writers[0].startMs = v; }],
    ['.writers[0].memoryMb', (r, v) => { r.writers[0].memoryMb = v; }],
    ['.bench[0].startMs', (r, v) => { r.bench[0].startMs = v; }],
    ['.bench[0].memoryMb', (r, v) => { r.bench[0].memoryMb = v; }],
  ];
  for (const [suffix, set] of places) {
    for (const ok of [null, 0, 12]) assert.deepEqual(laneErrors((r) => set(r, ok)), [], `${suffix} ${ok} was refused`);
    for (const bad of [-1, 1.5, '3']) {
      assert.equal(errorsAt(laneErrors((r) => set(r, bad)), suffix).length, 1, `${suffix} accepted ${JSON.stringify(bad)}`);
    }
  }
  assert.equal(errorsAt(laneErrors((r) => { r.bench[0].writers = null; }), '.bench[0].writers').length, 1);
});

test('refuses a schemaVersion other than 1, and a time that is not UTC, in each time field', () => {
  assert.equal(errorsAt(laneErrors((r) => { r.schemaVersion = 2; }), '.schemaVersion').length, 1);
  for (const [suffix, set] of [
    ['.observedAt', (r, v) => { r.observedAt = v; }],
    ['.lastActivityAt', (r, v) => { r.lastActivityAt = v; }],
    ['.writers[0].startedAt', (r, v) => { r.writers[0].startedAt = v; }],
  ]) {
    assert.deepEqual(laneErrors((r) => set(r, '2026-12-21T16:30:00Z')), []);
    for (const bad of ['2026-12-21T16:30:00+02:00', '2026-02-30T16:30:00Z', '2026-12-21', null]) {
      assert.ok(errorsAt(laneErrors((r) => set(r, bad)), suffix).length >= 1, `${suffix} accepted ${bad}`);
    }
  }
});

test('keeps the snapshot file in the unknown-field message of the snapshot schema', () => {
  const errors = checkSnapshot(schema, changed((snapshot) => { firstIdea(snapshot).colour = 'red'; }));
  assert.match(errorsAt(errors, '.colour')[0].message, /schema\/snapshot\.schema\.json/);
});

test('holds no secret-like string in a lane fixture, and no path other than /home/agent/x', () => {
  for (const name of allFixtureNames().filter(isLaneFixture)) {
    const text = readFixture(name);
    assert.doesNotMatch(text, /ghp_[A-Za-z0-9]|github_pat_[A-Za-z0-9]|-----BEGIN [A-Z]|\/Users\/|~\/|@/, `${name} holds a secret-like string`);
    for (const match of text.matchAll(/\/home\/[^"\s]*/g)) assert.equal(match[0], '/home/agent/x', `${name} holds ${match[0]}`);
  }
});

test('documents the lane schema and its 16 KiB cap in the README', () => {
  const readme = readFileSync(readmePath, 'utf8');
  assert.ok(readme.includes('lane-record.schema.json'));
  assert.ok(readme.includes('16 KiB'));
});

const factoryPath = new URL('./factory-record.schema.json', import.meta.url);
const factorySchema = JSON.parse(readFileSync(factoryPath, 'utf8'));
const factoryText = readFixture('factory/factory-all-well.json');
const factoryRecord = JSON.parse(factoryText);

const FACTORY_LAYOUT = {
  root: ['schemaVersion', 'observedAt', 'main', 'envs', 'release', 'owner', 'totals'],
  main: ['state', 'fullRun', 'pushRun', 'fullRunUrl', 'pushRunUrl', 'headSha', 'checkedAt'],
  envs: ['nonprod', 'prod'],
  ownerItem: ['text', 'url'],
  totals: ['openPulls', 'openPullsOver2h', 'merged24h', 'ticketsByTier', 'terminals'],
  tierRow: ['tier', 'open'],
  terminal: ['host', 'live', 'working'],
};

const FACTORY_OPTIONAL = { main: ['fullRunCompletedAt', 'pushRunCompletedAt'] };

function factoryErrors(mutate) {
  const copy = structuredClone(factoryRecord);
  mutate(copy);
  return checkSnapshot(factorySchema, JSON.stringify(copy, null, 2));
}

function factoryFixtureNames() {
  return readdirSync(new URL('factory/', fixturesDir)).filter((name) => name.endsWith('.json')).sort().map((name) => `factory/${name}`);
}

test('accepts the factory fixtures, and refuses each fixture named refused-factory-', () => {
  const names = factoryFixtureNames();
  for (const name of ['factory-all-well.json', 'factory-main-red.json', 'factory-minimal.json', 'factory-old-full-run.json', 'refused-factory-path.json', 'refused-factory-unknown-field.json', 'refused-factory-long-text.json', 'refused-factory-run-url-other-host.json', 'refused-factory-run-url-other-repo.json', 'refused-factory-completed-offset.json']) {
    assert.ok(names.includes(`factory/${name}`), `factory/${name} is missing`);
  }
  for (const name of names) {
    const errors = checkSnapshot(factorySchema, readFixture(name));
    if (name.startsWith('factory/refused-')) {
      assert.ok(errors.length > 0, `${name} was accepted`);
    } else {
      assert.deepEqual(errors, [], `${name} was refused`);
    }
  }
});

test('shows a green main, three owner items (one with no URL) and two terminals in the all-well factory fixture', () => {
  assert.equal(factoryRecord.main.state, 'green');
  assert.equal(factoryRecord.owner.length, 3);
  assert.equal(factoryRecord.owner.some((item) => item.url === null), true);
  assert.ok(factoryRecord.totals.ticketsByTier.length >= 2);
  assert.equal(factoryRecord.totals.terminals.length, 2);
});

test('shows a red main with a run id and a head in the main-red factory fixture', () => {
  const red = JSON.parse(readFixture('factory/factory-main-red.json'));
  assert.equal(red.main.state, 'red');
  assert.match(red.main.fullRun, /^[0-9]+$/);
  assert.match(red.main.headSha, /^[0-9a-f]{8}$/);
});

test('shows null, unknown and empty lists in the minimal factory fixture', () => {
  const minimal = JSON.parse(readFixture('factory/factory-minimal.json'));
  assert.equal(minimal.main.state, 'unknown');
  for (const field of ['fullRun', 'pushRun', 'fullRunUrl', 'pushRunUrl', 'headSha']) assert.equal(minimal.main[field], null, `${field} is not null`);
  assert.deepEqual(minimal.envs, { nonprod: 'unknown', prod: 'unknown' });
  assert.equal(minimal.release, null);
  assert.deepEqual(minimal.owner, []);
  assert.deepEqual(minimal.totals.ticketsByTier, []);
  assert.deepEqual(minimal.totals.terminals, []);
});

test('names the field in each refused factory fixture', () => {
  const path = checkSnapshot(factorySchema, readFixture('factory/refused-factory-path.json'));
  assert.equal(path.length, 1, JSON.stringify(path));
  assert.equal(path[0].path.startsWith('$.owner[0].text'), true, JSON.stringify(path));
  assert.match(path[0].message, /\.owner\[0\]\.text does not match/);
  const unknown = checkSnapshot(factorySchema, readFixture('factory/refused-factory-unknown-field.json'));
  assert.equal(unknown.length, 1, JSON.stringify(unknown));
  assert.equal(unknown[0].path, '$.colour');
  assert.match(unknown[0].message, /unknown field/);
  assert.match(unknown[0].message, /schema\/factory-record\.schema\.json/);
  const long = checkSnapshot(factorySchema, readFixture('factory/refused-factory-long-text.json'));
  assert.equal(long.length, 1, JSON.stringify(long));
  assert.equal(long[0].path, '$.release');
  assert.match(long[0].message, /81 characters, over the 80-character limit/);
  assert.equal(JSON.parse(readFixture('factory/refused-factory-long-text.json')).release.length, 81);
});

test('states each field of the factory layout, and no other field', () => {
  const defs = factorySchema.$defs;
  assert.deepEqual(Object.keys(factorySchema.properties).sort(), [...FACTORY_LAYOUT.root].sort());
  assert.deepEqual([...factorySchema.required].sort(), [...FACTORY_LAYOUT.root].sort());
  const nodes = {
    main: factorySchema.properties.main,
    envs: factorySchema.properties.envs,
    ownerItem: defs.ownerItem,
    totals: factorySchema.properties.totals,
    tierRow: defs.tierRow,
    terminal: defs.terminal,
  };
  for (const [name, node] of Object.entries(nodes)) {
    const resolved = node.$ref === undefined ? node : defs[node.$ref.slice('#/$defs/'.length)];
    assert.deepEqual(Object.keys(resolved.properties).sort(), [...FACTORY_LAYOUT[name], ...(FACTORY_OPTIONAL[name] ?? [])].sort(), `${name} differs`);
    assert.deepEqual([...resolved.required].sort(), [...FACTORY_LAYOUT[name]].sort(), `${name} required differs`);
    assert.equal(resolved.additionalProperties, false, `${name} allows unknown fields`);
  }
});

test('takes the completion time of the full run and of the push run as a UTC time or null, and never requires them', () => {
  for (const field of FACTORY_OPTIONAL.main) {
    const set = (value) => (r) => { r.main[field] = value; };
    for (const ok of ['2026-12-18T09:40:00Z', null]) assert.deepEqual(factoryErrors(set(ok)), [], `${field} ${ok} was refused`);
    for (const bad of ['2026-12-18T10:40:00+01:00', '2026-12-18', '2026-12-18T09:40:00', 'yesterday', '', 1765951200]) {
      assert.ok(errorsAt(factoryErrors(set(bad)), `.main.${field}`).length >= 1, `${field} accepted ${JSON.stringify(bad)}`);
    }
  }
  assert.deepEqual(factoryErrors((r) => { delete r.main.fullRunCompletedAt; delete r.main.pushRunCompletedAt; }), []);
});

test('names the completion time that the factory record refuses in the refused fixture', () => {
  const errors = checkSnapshot(factorySchema, readFixture('factory/refused-factory-completed-offset.json'));
  assert.equal(errors.length, 1, JSON.stringify(errors));
  assert.equal(errors[0].path, '$.main.fullRunCompletedAt');
});

test('reads the factory schema with only the keywords that the checker reads', () => {
  assert.deepEqual(unsupportedKeywords(factorySchema), []);
});

test('caps a factory record at 16 KiB, and names 16 KiB in the refusal', () => {
  assert.equal(factorySchema['x-maxFileBytes'], 16384);
  assert.equal(factorySchema['x-schemaFile'], 'schema/factory-record.schema.json');
  const errors = checkSnapshot(factorySchema, `${factoryText}${' '.repeat(16385)}`);
  assert.equal(errors.length, 1);
  assert.match(errors[0].message, /16 KiB/);
});

const FACTORY_TEXT_PLACES = [
  ['.release', (r, v) => { r.release = v; }],
  ['.owner[0].text', (r, v) => { r.owner[0].text = v; }],
];

test('refuses a text field of 81 characters and accepts one of 80, in each factory text field', () => {
  for (const [suffix, set] of FACTORY_TEXT_PLACES) {
    assert.deepEqual(factoryErrors((r) => set(r, 'x'.repeat(80))), [], `${suffix} of 80 was refused`);
    const errors = errorsAt(factoryErrors((r) => set(r, 'x'.repeat(81))), suffix);
    assert.equal(errors.length, 1, `${suffix} of 81 was accepted`);
    assert.match(errors[0].message, /over the 80-character limit/);
  }
});

test('refuses a factory text field that holds a redaction string', () => {
  for (const text of ['ghp_', 'github_pat_', '-----BEGIN', '/home/agent/x', '/Users/agent/x', '~/x']) {
    for (const [suffix, set] of FACTORY_TEXT_PLACES) {
      assert.equal(errorsAt(factoryErrors((r) => set(r, `see ${text} here`)), suffix).length, 1, `${suffix} with ${text} was accepted`);
    }
  }
});

test('refuses a factory text field that holds an email address', () => {
  for (const [suffix, set] of FACTORY_TEXT_PLACES) {
    assert.equal(errorsAt(factoryErrors((r) => set(r, 'ask jun@example.com now')), suffix).length, 1, `${suffix} accepted an email`);
  }
});

test('accepts a null release and an empty text of no field', () => {
  assert.deepEqual(factoryErrors((r) => { r.release = null; }), []);
  assert.equal(errorsAt(factoryErrors((r) => { r.release = ''; }), '.release').length, 1);
  assert.equal(errorsAt(factoryErrors((r) => { r.owner[0].text = ''; }), '.owner[0].text').length, 1);
});

test('refuses a factory list over its cap and accepts one at its cap', () => {
  const places = {
    owner: [10, (r, items) => { r.owner = items; }, (r) => r.owner[0], '.owner'],
    ticketsByTier: [20, (r, items) => { r.totals.ticketsByTier = items; }, (r) => r.totals.ticketsByTier[0], '.totals.ticketsByTier'],
    terminals: [4, (r, items) => { r.totals.terminals = items; }, (r) => r.totals.terminals[0], '.totals.terminals'],
  };
  for (const [list, [cap, set, first, suffix]] of Object.entries(places)) {
    const fill = (count) => (r) => { const item = first(r); set(r, Array.from({ length: count }, () => structuredClone(item))); };
    assert.deepEqual(factoryErrors(fill(cap)), [], `${list} at ${cap} was refused`);
    const errors = errorsAt(factoryErrors(fill(cap + 1)), suffix);
    assert.equal(errors.length, 1, `${list} at ${cap + 1} was accepted`);
    assert.match(errors[0].message, new RegExp(`over the ${cap}-item limit`));
  }
});

test('refuses an unknown factory field at the root, in each block and in each list item, and names it', () => {
  const places = ['', '.main', '.envs', '.totals', '.owner[0]', '.totals.ticketsByTier[0]', '.totals.terminals[0]'];
  for (const place of places) {
    const errors = factoryErrors((r) => {
      const target = place === '' ? r : place.slice(1).split('.').reduce((node, key) => {
        const match = /^(\w+)\[(\d+)\]$/.exec(key);
        return match ? node[match[1]][Number(match[2])] : node[key];
      }, r);
      target.colour = 'red';
    });
    assert.equal(errorsAt(errors, `${place}.colour`).length, 1, `${place || 'root'} accepted colour`);
  }
});

test('refuses a factory record that lacks any field of the layout, and names it', () => {
  for (const field of FACTORY_LAYOUT.root) {
    const errors = factoryErrors((r) => { delete r[field]; });
    assert.ok(errors.some((error) => error.message.startsWith(`${field} is required`)), `${field} may be omitted`);
  }
  for (const [block, fields] of [['main', FACTORY_LAYOUT.main], ['envs', FACTORY_LAYOUT.envs], ['totals', FACTORY_LAYOUT.totals]]) {
    for (const field of fields) {
      const errors = factoryErrors((r) => { delete r[block][field]; });
      assert.ok(errors.some((error) => error.message.startsWith(`${field} is required`) && error.path === `$.${block}`), `${block}.${field} may be omitted`);
    }
  }
});

test('takes a run id of digits or null, and refuses a run id with a non-digit', () => {
  for (const field of ['fullRun', 'pushRun']) {
    const set = (v) => (r) => { r.main[field] = v; };
    for (const ok of ['1', '27183645912', null]) assert.deepEqual(factoryErrors(set(ok)), [], `${field} ${ok} was refused`);
    for (const bad of ['', '12a4', 'abc', '-1', '1.5', ' 12', '12 ', '0x1f', 123, '1'.repeat(21)]) {
      assert.equal(errorsAt(factoryErrors(set(bad)), `.main.${field}`).length >= 1, true, `${field} accepted ${JSON.stringify(bad)}`);
    }
  }
});

test('takes a run address of corekraft/kore or null, and refuses an address of another host or repository', () => {
  const run = 'https://github.com/corekraft/kore/actions/runs/27183645912';
  for (const field of ['fullRunUrl', 'pushRunUrl']) {
    const set = (v) => (r) => { r.main[field] = v; };
    for (const ok of [run, `https://github.com/corekraft/kore/actions/runs/${'1'.repeat(20)}`, null]) {
      assert.deepEqual(factoryErrors(set(ok)), [], `${field} ${ok} was refused`);
    }
    for (const bad of [
      run.replace('github.com', 'example.com'),
      run.replace('github.com', 'github.com.example.com'),
      run.replace('corekraft/kore', 'corekraft/other'),
      run.replace('corekraft/kore', 'other/kore'),
      run.replace('https:', 'http:'),
      run.replace('actions/runs', 'pull'),
      `${run}/job/1`,
      `${run}?x=1`,
      `${run}a`,
      'https://github.com/corekraft/kore/actions/runs/',
      '',
      27183645912,
    ]) {
      assert.ok(errorsAt(factoryErrors(set(bad)), `.main.${field}`).length >= 1, `${field} accepted ${JSON.stringify(bad)}`);
    }
  }
});

test('names the address in each refused run address fixture', () => {
  for (const [name, path] of [['other-host', '$.main.fullRunUrl'], ['other-repo', '$.main.pushRunUrl']]) {
    const errors = checkSnapshot(factorySchema, readFixture(`factory/refused-factory-run-url-${name}.json`));
    assert.deepEqual(errors.map((error) => error.path), [path], name);
  }
});

test('takes a head of 8 lowercase hex characters or null, and refuses any other head', () => {
  const set = (v) => (r) => { r.main.headSha = v; };
  for (const ok of ['1c0bde3f', '00000000', null]) assert.deepEqual(factoryErrors(set(ok)), [], `${ok} was refused`);
  for (const bad of ['1c0bde3', '1c0bde3fd', '1C0BDE3F', '1c0bde3g', '', '1c0bde3fd28fd4b3036c55ecb4106fb2f37ba8c0']) {
    assert.equal(errorsAt(factoryErrors(set(bad)), '.main.headSha').length, 1, `${JSON.stringify(bad)} was accepted`);
  }
});

test('takes only the listed words for main state and each env state', () => {
  const words = {
    '.main.state': [(r, v) => { r.main.state = v; }, ['green', 'red', 'unknown']],
    '.envs.nonprod': [(r, v) => { r.envs.nonprod = v; }, ['up', 'down', 'unknown']],
    '.envs.prod': [(r, v) => { r.envs.prod = v; }, ['up', 'down', 'unknown']],
  };
  for (const [suffix, [set, allowed]] of Object.entries(words)) {
    for (const word of allowed) assert.deepEqual(factoryErrors((r) => set(r, word)), [], `${suffix} ${word} was refused`);
    for (const bad of ['yellow', '', null]) {
      assert.equal(errorsAt(factoryErrors((r) => set(r, bad)), suffix).length, 1, `${suffix} accepted ${JSON.stringify(bad)}`);
    }
  }
  assert.equal(errorsAt(factoryErrors((r) => { r.envs.nonprod = 'green'; }), '.envs.nonprod').length, 1);
  assert.equal(errorsAt(factoryErrors((r) => { r.main.state = 'up'; }), '.main.state').length, 1);
});

test('accepts an owner URL of an issue or a pull of corekraft/kore or null, and refuses any other URL', () => {
  const set = (v) => (r) => { r.owner[0].url = v; };
  for (const ok of [
    'https://github.com/corekraft/kore/issues/8149',
    'https://github.com/corekraft/kore/pull/8148',
    null,
  ]) {
    assert.deepEqual(factoryErrors(set(ok)), [], `${ok} was refused`);
  }
  for (const url of [
    'https://github.com/corekraft/kore/actions/runs/1',
    'https://github.com/corekraft/kore/issues/',
    'https://github.com/corekraft/kore/issues/8149/files',
    'https://github.com/corekraft/kore/issues/81a',
    'https://github.com/corekraft/kore/pulls/8148',
    'https://github.com/corekraft/other/issues/8149',
    'https://github.com/other/kore/pull/8148',
    'http://github.com/corekraft/kore/pull/8148',
    'https://example.com/corekraft/kore/pull/8148',
    'https://github.com/corekraft/kore/pull/8148?x=1',
    'https://github.com/corekraft/kore/pull/8148#top',
    '',
  ]) {
    assert.equal(errorsAt(factoryErrors(set(url)), '.owner[0].url').length >= 1, true, `${url} was accepted`);
  }
});

test('takes a whole number of 0 or more for each count, and refuses a negative, a fraction, a string or null', () => {
  const places = [
    ['.totals.openPulls', (r, v) => { r.totals.openPulls = v; }],
    ['.totals.openPullsOver2h', (r, v) => { r.totals.openPullsOver2h = v; }],
    ['.totals.merged24h', (r, v) => { r.totals.merged24h = v; }],
    ['.totals.ticketsByTier[0].open', (r, v) => { r.totals.ticketsByTier[0].open = v; }],
    ['.totals.terminals[0].live', (r, v) => { r.totals.terminals[0].live = v; }],
    ['.totals.terminals[0].working', (r, v) => { r.totals.terminals[0].working = v; }],
  ];
  for (const [suffix, set] of places) {
    for (const ok of [0, 12]) assert.deepEqual(factoryErrors((r) => set(r, ok)), [], `${suffix} ${ok} was refused`);
    for (const bad of [-1, 1.5, '3', null]) {
      assert.equal(errorsAt(factoryErrors((r) => set(r, bad)), suffix).length, 1, `${suffix} accepted ${JSON.stringify(bad)}`);
    }
  }
});

test('takes a slug for a tier and a terminal host, and refuses any other text', () => {
  for (const [suffix, set] of [
    ['.totals.ticketsByTier[0].tier', (r, v) => { r.totals.ticketsByTier[0].tier = v; }],
    ['.totals.terminals[0].host', (r, v) => { r.totals.terminals[0].host = v; }],
  ]) {
    for (const ok of ['now-1', 'kore-agent-runner', 'a']) assert.deepEqual(factoryErrors((r) => set(r, ok)), [], `${suffix} ${ok} was refused`);
    for (const bad of ['', 'Now 1', 'now_1', '/home/agent/x', 'x'.repeat(41), null]) {
      assert.equal(errorsAt(factoryErrors((r) => set(r, bad)), suffix).length >= 1, true, `${suffix} accepted ${JSON.stringify(bad)}`);
    }
  }
});

test('refuses a schemaVersion other than 1, and a time that is not UTC, in each factory time field', () => {
  assert.equal(errorsAt(factoryErrors((r) => { r.schemaVersion = 2; }), '.schemaVersion').length, 1);
  for (const [suffix, set] of [
    ['.observedAt', (r, v) => { r.observedAt = v; }],
    ['.main.checkedAt', (r, v) => { r.main.checkedAt = v; }],
  ]) {
    assert.deepEqual(factoryErrors((r) => set(r, '2026-12-21T16:30:00Z')), []);
    for (const bad of ['2026-12-21T16:30:00+02:00', '2026-02-30T16:30:00Z', '2026-12-21', null]) {
      assert.ok(errorsAt(factoryErrors((r) => set(r, bad)), suffix).length >= 1, `${suffix} accepted ${bad}`);
    }
  }
});

test('refuses a field of the wrong type for each block', () => {
  assert.equal(errorsAt(factoryErrors((r) => { r.main = []; }), '.main').length, 1);
  assert.equal(errorsAt(factoryErrors((r) => { r.owner = {}; }), '.owner').length, 1);
  assert.equal(errorsAt(factoryErrors((r) => { r.totals.terminals = 'none'; }), '.totals.terminals').length, 1);
});

test('holds no secret-like string in a factory fixture, and no path other than /home/agent/x', () => {
  for (const name of factoryFixtureNames()) {
    const text = readFixture(name);
    assert.doesNotMatch(text, /ghp_[A-Za-z0-9]|github_pat_[A-Za-z0-9]|-----BEGIN [A-Z]|\/Users\/|~\/|@/, `${name} holds a secret-like string`);
    for (const match of text.matchAll(/\/home\/[^"\s]*/g)) assert.equal(match[0], '/home/agent/x', `${name} holds ${match[0]}`);
  }
});

test('documents each factory fixture, the factory schema and its 16 KiB cap in the README', () => {
  const readme = readFileSync(readmePath, 'utf8');
  for (const name of factoryFixtureNames()) assert.ok(readme.includes(`fixtures/${name}`), `README does not name ${name}`);
  assert.ok(readme.includes('factory-record.schema.json'));
  assert.ok(readme.includes('16 KiB'));
  assert.ok(readme.includes('## Factory record'));
});

const LANES_FIXTURE = 'snapshot-with-lanes.json';

function withLanes(mutate) {
  const copy = JSON.parse(readFixture(LANES_FIXTURE));
  mutate(copy);
  return JSON.stringify(copy, null, 2);
}

function renameRefs(node, prefix = 'lane') {
  if (Array.isArray(node)) return node.map((child) => renameRefs(child, prefix));
  if (node === null || typeof node !== 'object') return node;
  return Object.fromEntries(
    Object.entries(node).map(([key, child]) => [
      key,
      key === '$ref' ? child.replace(/^#\/\$defs\/(.)/, (_, first) => `#/$defs/${prefix}${first.toUpperCase()}`) : renameRefs(child, prefix),
    ]),
  );
}

test('accepts the snapshot-with-lanes fixture, which holds two lanes ordered by name, the second silent', () => {
  const text = readFixture(LANES_FIXTURE);
  assert.deepEqual(checkSnapshot(schema, text), []);
  const { lanes } = JSON.parse(text);
  assert.deepEqual(lanes.map((lane) => lane.name), ['agent-runtime', 'delivery-probe']);
  assert.deepEqual(lanes.map((lane) => lane.silent), [false, true]);
  for (const lane of lanes) assert.ok(lane.asOf, `${lane.name} has no asOf`);
});

test('accepts a snapshot with an empty lanes block, and a snapshot with no lanes block', () => {
  assert.deepEqual(checkSnapshot(schema, withLanes((snapshot) => { snapshot.lanes = []; })), []);
  assert.equal(Object.hasOwn(allWell, 'lanes'), false);
  assert.deepEqual(checkSnapshot(schema, allWellText), []);
});

test('keeps lanes out of the required list of the snapshot', () => {
  assert.equal(schema.required.includes('lanes'), false);
});

test('states the lane of a snapshot as the lane record plus asOf and silent, with the lane record definitions', () => {
  const expected = { ...renameRefs(laneSchema.properties), asOf: { $ref: '#/$defs/utcDateTime' }, silent: { type: 'boolean' } };
  const stated = schema.$defs.snapshotLane;
  assert.deepEqual(stated.properties, expected);
  assert.deepEqual([...stated.required].sort(), [...LANE_RECORD_FIELDS, 'asOf', 'silent'].sort());
  assert.equal(stated.additionalProperties, false);
  for (const [name, definition] of Object.entries(laneSchema.$defs)) {
    const renamed = `lane${name[0].toUpperCase()}${name.slice(1)}`;
    assert.deepEqual(schema.$defs[renamed], renameRefs(definition), `${renamed} differs from the ${name} of the lane record`);
  }
});

test('refuses a lane of a snapshot that lacks asOf or silent, and names the field', () => {
  for (const field of ['asOf', 'silent']) {
    const errors = checkSnapshot(schema, withLanes((snapshot) => { delete snapshot.lanes[0][field]; }));
    assert.ok(errorsAt(errors, '.lanes[0]').some((error) => error.message.includes(`${field} is required`)), `${field} was not required`);
  }
});

test('refuses an unknown field of a lane of a snapshot, a silent that is not a boolean, and an asOf that is not UTC', () => {
  assert.equal(errorsAt(checkSnapshot(schema, withLanes((snapshot) => { snapshot.lanes[0].colour = 'red'; })), '.lanes[0].colour').length, 1);
  assert.equal(errorsAt(checkSnapshot(schema, withLanes((snapshot) => { snapshot.lanes[0].silent = 'no'; })), '.lanes[0].silent').length, 1);
  assert.ok(errorsAt(checkSnapshot(schema, withLanes((snapshot) => { snapshot.lanes[0].asOf = '2026-12-21T16:30:00+01:00'; })), '.lanes[0].asOf').length >= 1);
});

test('refuses a path in the text of a lane of a snapshot, as the lane record does', () => {
  const errors = checkSnapshot(schema, withLanes((snapshot) => { snapshot.lanes[1].now = 'edit /home/agent/x now'; }));
  assert.equal(errorsAt(errors, '.lanes[1].now').length, 1);
});

test('refuses a lane of a snapshot that holds a nested field the lane record does not name', () => {
  const errors = checkSnapshot(schema, withLanes((snapshot) => { snapshot.lanes[0].pulls[0].colour = 'red'; }));
  assert.equal(errorsAt(errors, '.lanes[0].pulls[0].colour').length, 1);
});

test('accepts lanesLeftOut as a whole number of 1 or more, and keeps it out of the required list', () => {
  assert.deepEqual(checkSnapshot(schema, withLanes((snapshot) => { snapshot.lanesLeftOut = 1; })), []);
  assert.equal(schema.required.includes('lanesLeftOut'), false);
});

test('refuses a lanesLeftOut of zero, a fraction, a text or null', () => {
  for (const value of [0, 1.5, '3', null]) {
    const errors = checkSnapshot(schema, withLanes((snapshot) => { snapshot.lanesLeftOut = value; }));
    assert.equal(errorsAt(errors, '.lanesLeftOut').length >= 1, true, `${value} was accepted`);
  }
});

test('accepts laneSubjectsLeftOut as a whole number of 1 or more, and refuses zero or a text', () => {
  const withSubjects = (value) => withLanes((snapshot) => { snapshot.laneSubjectsLeftOut = value; });
  assert.deepEqual(checkSnapshot(schema, withSubjects(2)), []);
  for (const value of [0, 1.5, '3', null]) {
    const errors = checkSnapshot(schema, withSubjects(value));
    assert.equal(errorsAt(errors, '.laneSubjectsLeftOut').length >= 1, true, `${value} was accepted`);
  }
  assert.equal(schema.required.includes('laneSubjectsLeftOut'), false);
});

test('names the snapshot-with-lanes fixture and the lanes block in the README', () => {
  const readme = readFileSync(readmePath, 'utf8');
  assert.ok(readme.includes(`fixtures/${LANES_FIXTURE}`));
  assert.match(readme, /`lanes`/);
  assert.match(readme, /`lanesLeftOut`/);
});

const FACTORY_FIXTURE = 'snapshot-with-factory.json';

function withFactory(mutate) {
  const copy = JSON.parse(readFixture(FACTORY_FIXTURE));
  mutate(copy.factory, copy);
  return JSON.stringify(copy, null, 2);
}

function factoryPathsOf(mutate) {
  return checkSnapshot(schema, withFactory(mutate)).map((error) => error.path);
}

test('accepts the snapshot-with-factory fixture, which holds the all-well factory record, asOf and stale', () => {
  const text = readFixture(FACTORY_FIXTURE);
  assert.deepEqual(checkSnapshot(schema, text), []);
  const { factory } = JSON.parse(text);
  assert.deepEqual(factory, { ...factoryRecord, asOf: '2026-12-21T18:30:00Z', stale: false });
});

test('keeps factory out of the required list of the snapshot, and accepts a snapshot with no factory block', () => {
  assert.equal(schema.required.includes('factory'), false);
  assert.equal(Object.hasOwn(allWell, 'factory'), false);
  assert.deepEqual(checkSnapshot(schema, allWellText), []);
});

test('states the factory of a snapshot as the factory record plus asOf and stale, with the factory record definitions', () => {
  const expected = { ...renameRefs(factorySchema.properties, 'factory'), asOf: { $ref: '#/$defs/utcDateTime' }, stale: { type: 'boolean' } };
  const stated = schema.$defs.snapshotFactory;
  assert.deepEqual(stated.properties, expected);
  assert.deepEqual([...stated.required].sort(), [...FACTORY_RECORD_FIELDS, 'asOf', 'stale'].sort());
  assert.equal(stated.additionalProperties, false);
  for (const [name, definition] of Object.entries(factorySchema.$defs)) {
    const renamed = `factory${name[0].toUpperCase()}${name.slice(1)}`;
    assert.deepEqual(schema.$defs[renamed], renameRefs(definition, 'factory'), `${renamed} differs from the ${name} of the factory record`);
  }
});

test('refuses a factory block that lacks asOf or stale, and names the field', () => {
  for (const field of ['asOf', 'stale']) {
    const errors = checkSnapshot(schema, withFactory((factory) => { delete factory[field]; }));
    assert.ok(errorsAt(errors, '.factory').some((error) => error.message.includes(`${field} is required`)), `${field} was not required`);
  }
});

test('refuses an unknown field, a stale that is not a boolean, an asOf that is not UTC and an @ in a factory block', () => {
  assert.deepEqual(factoryPathsOf((factory) => { factory.colour = 'red'; }), ['$.factory.colour']);
  assert.deepEqual(factoryPathsOf((factory) => { factory.totals.terminals[0].colour = 'red'; }), ['$.factory.totals.terminals[0].colour']);
  assert.deepEqual(factoryPathsOf((factory) => { factory.stale = 'no'; }), ['$.factory.stale']);
  assert.deepEqual(factoryPathsOf((factory) => { factory.asOf = '2026-12-21T19:30:00+01:00'; }), ['$.factory.asOf']);
  assert.deepEqual(factoryPathsOf((factory) => { factory.owner[0].text = 'ask @someone'; }), ['$.factory.owner[0].text']);
});

test('names the snapshot-with-factory fixture and the factory block in the README', () => {
  const readme = readFileSync(readmePath, 'utf8');
  assert.ok(readme.includes(`fixtures/${FACTORY_FIXTURE}`));
  assert.ok(readme.includes('## Factory in the snapshot'));
});

test('holds a literal for every pattern that a checked-in schema file states, and each literal is that pattern', () => {
  const patterns = new Set();
  for (const name of readdirSync(new URL('./', import.meta.url)).filter((file) => file.endsWith('.schema.json'))) {
    collectPatterns(JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8')), patterns);
  }
  assert.ok(patterns.size > 0, 'no schema file states a pattern');
  for (const pattern of patterns) {
    const literal = literalFor(pattern);
    assert.ok(literal, `${pattern} has no literal in check.mjs`);
    assert.equal(literal.flags, 'u', `the literal for ${pattern} has no u flag`);
    assert.equal(literal.source, regexpSource(pattern), `the literal for ${pattern} is another pattern`);
  }
});

function schemaWithPattern(pattern) {
  return {
    'x-maxFileBytes': 1024,
    type: 'object',
    properties: { name: { type: 'string', pattern } },
  };
}

function noLiteralMessage(pattern) {
  return `Invalid regular expression: /${pattern}/u: check.mjs has no literal for this pattern. Add the pattern and its literal to PATTERNS in schema/check.mjs.`;
}

test('throws the no-literal error for an unlisted pattern, naming the fix', () => {
  assert.throws(
    () => checkSnapshot(schemaWithPattern('^never-listed$'), '{"name":"never-listed"}'),
    { name: 'SyntaxError', message: noLiteralMessage('^never-listed$') },
  );
});

test('throws the no-literal error for an unlisted pattern with a closed group', () => {
  assert.throws(
    () => checkSnapshot(schemaWithPattern('^(ab)$'), '{"name":"ab"}'),
    { name: 'SyntaxError', message: noLiteralMessage('^(ab)$') },
  );
});

test('throws the no-literal error for an unlisted pattern with a closed class', () => {
  assert.throws(
    () => checkSnapshot(schemaWithPattern('^[a-z]+$'), '{"name":"value"}'),
    { name: 'SyntaxError', message: noLiteralMessage('^[a-z]+$') },
  );
});

test('throws the unterminated character class error for a pattern with no closing bracket', () => {
  assert.throws(
    () => checkSnapshot(schemaWithPattern('['), '{"name":"value"}'),
    { name: 'SyntaxError', message: 'Invalid regular expression: /[/u: Unterminated character class' },
  );
});

test('throws the unterminated group error for a pattern with no closing bracket', () => {
  assert.throws(
    () => checkSnapshot(schemaWithPattern('('), '{"name":"value"}'),
    { name: 'SyntaxError', message: 'Invalid regular expression: /(/u: Unterminated group' },
  );
});

function regexpSource(pattern) {
  let inClass = false;
  let source = '';
  for (let index = 0; index < pattern.length; index += 1) {
    const char = pattern[index];
    if (char === '\\') {
      source += char + pattern[index + 1];
      index += 1;
      continue;
    }
    if (char === '[') inClass = true;
    if (char === ']') inClass = false;
    source += char === '/' && !inClass ? '\\/' : char;
  }
  return source;
}

function collectPatterns(node, found) {
  if (Array.isArray(node)) {
    for (const item of node) collectPatterns(item, found);
    return;
  }
  if (node === null || typeof node !== 'object') return;
  for (const [key, value] of Object.entries(node)) {
    if (key === 'pattern' && typeof value === 'string') found.add(value);
    else collectPatterns(value, found);
  }
}
