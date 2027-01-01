import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { CardList } from './CardList';
import { SummaryBar, type AvailabilityShown } from './SummaryBar';
import { ALL_WELL } from './fixture-snapshots';
import type { Feature, Service, Snapshot, Uptime } from './verdict';

const NOW = new Date('2026-12-16T09:00:00Z');
const FRESH = '2026-12-16T08:59:00Z';

afterEach(() => {
  cleanup();
});

function uptime(overrides: Partial<Uptime> = {}): Uptime {
  return {
    state: 'up',
    lastRecord: FRESH,
    strip: [],
    worstDay: null,
    deploys: null,
    asOf: FRESH,
    ...overrides,
  };
}

function offFeature(): Feature {
  return {
    name: 'platform-portal',
    group: null,
    cells: { 'kore-nonprod': { cell: 'off', since: null, reason: null } },
    asOf: FRESH,
  };
}

function platform(
  name: string,
  reading: Uptime | undefined,
  features: Feature[] = [],
): Service {
  return {
    name,
    platform: true,
    ideas: [],
    features,
    uptime: reading === undefined ? {} : { 'kore-nonprod': reading },
  };
}

function snapshotWith(services: Service[]): Snapshot {
  return { ...ALL_WELL, services, plans: [] };
}

const SERVICES = snapshotWith([
  platform('Grafana', uptime({ state: 'up' })),
  platform('Argo CD', uptime({ state: 'down' })),
  platform('Backstage', uptime({ state: 'unknown' }), [offFeature()]),
  platform('Keycloak', undefined),
]);

function links(container: HTMLElement): HTMLAnchorElement[] {
  return [...container.querySelectorAll<HTMLAnchorElement>('.summary-services a')];
}

test.each([
  ['Grafana', 'up', 'Grafana up'],
  ['Argo CD', 'not-up', 'Argo CD not up'],
  ['Backstage', 'switched-off', 'Backstage switched off'],
  ['Keycloak', 'not-known', 'Keycloak not known'],
] as const)('with the flag on the list shows %s as %s', (name, state, text) => {
  const { container } = render(
    <SummaryBar snapshot={SERVICES} now={NOW} availability={null} serviceStates />,
  );
  const link = links(container).find((candidate) => candidate.textContent.startsWith(name));
  expect(link?.dataset.state).toBe(state);
  expect(link?.textContent).toBe(text);
});

test('with the flag off a snapshot with no service keeps that line', () => {

  const reading: AvailabilityShown = {
    kind: 'answer',
    availability: {
      state: 'up',
      parts: [{ name: 'undercurrent-bff', availableReplicas: 1, specReplicas: 1 }],
      checkedAt: FRESH,
    },
  };

  const { container } = render(
    <SummaryBar snapshot={snapshotWith([])} now={NOW} availability={reading} />,
  );

  expect(container.querySelector('.summary-not-connected')?.textContent).toBe(
    'Ideas, features and uptime history not connected yet',
  );

});

test('with the flag off the list keeps its plain names and no service state', () => {
  const { container } = render(<SummaryBar snapshot={SERVICES} now={NOW} availability={null} />);
  expect(links(container).map((link) => link.textContent)).toStrictEqual([
    'Grafana',
    'Argo CD',
    'Backstage',
    'Keycloak',
  ]);
  expect(container.querySelectorAll('.summary-services [data-state]')).toHaveLength(0);
});

test('a new platform service in the snapshot appears in the list with its state and no edit', () => {
  const extra = snapshotWith([
    ...SERVICES.services,
    platform('New Service', uptime({ state: 'down' })),
  ]);
  const { container } = render(
    <SummaryBar snapshot={extra} now={NOW} availability={null} serviceStates />,
  );
  const link = links(container).find((candidate) => candidate.textContent.startsWith('New Service'));
  expect(link?.textContent).toBe('New Service not up');
  expect(link?.dataset.state).toBe('not-up');
});

test('a service card states the same service state behind the flag, and the old state word with it off', () => {
  const on = render(
    <CardList snapshot={SERVICES} source="file" now={NOW} serviceStates />,
  ).container;
  const states = [...on.querySelectorAll<HTMLElement>('article.cockpit-card')].map((card) => [
    card.dataset.service,
    card.querySelector('.card-state')?.textContent,
  ]);
  expect(states).toStrictEqual([
    ['Grafana', 'up'],
    ['Argo CD', 'not up'],
    ['Backstage', 'switched off'],
    ['Keycloak', 'not known'],
  ]);
  cleanup();
  const off = render(
    <CardList snapshot={SERVICES} source="file" now={NOW} />,
  ).container;
  expect(off.querySelector('article[data-service="Grafana"] .card-state')?.textContent).toBe('well');
  expect(off.querySelector('article[data-service="Backstage"] .card-state')?.textContent).toBe('well');
});

test('a platform card with no features or reading shows no missing sentence', () => {
  const { container } = render(
    <CardList snapshot={SERVICES} source="file" now={NOW} serviceStates />,
  );
  expect(container.querySelector('article[data-service="Keycloak"] .quiet')).toBeNull();
});

test('with the flag off a platform card with no features or reading keeps its missing sentence', () => {
  const { container } = render(
    <CardList snapshot={SERVICES} source="file" now={NOW} />,
  );
  expect(container.querySelector('article[data-service="Keycloak"] .quiet')?.textContent).toBe(
    'No features or uptime reported.',
  );
});

test('with the flag off a snapshot of platform services only keeps the not connected line', () => {
  const reading: AvailabilityShown = {
    kind: 'answer',
    availability: {
      state: 'up',
      parts: [{ name: 'undercurrent-bff', availableReplicas: 1, specReplicas: 1 }],
      checkedAt: FRESH,
    },
  };
  const platformOnly = snapshotWith([platform('Keycloak', undefined)]);
  const { container } = render(
    <SummaryBar snapshot={platformOnly} now={NOW} availability={reading} />,
  );
  expect(container.querySelector('.summary-not-connected')?.textContent).toBe(
    'Ideas, features and uptime history not connected yet',
  );
});
