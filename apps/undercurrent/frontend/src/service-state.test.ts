import { expect, test } from 'vitest';
import { serviceStateOf } from './service-state';
import type { Feature, Service, Uptime } from './verdict';

const NOW = new Date('2026-12-16T09:00:00Z');
const FRESH = '2026-12-16T08:59:00Z';
const STALE = '2026-12-16T08:50:00Z';
const STALE_FEATURE = '2026-12-16T08:40:00Z';
const FUTURE_FEATURE = '2026-12-16T09:30:00Z';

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

function offFeature(asOf: string = FRESH): Feature {
  return {
    name: 'platform-portal',
    group: null,
    cells: { 'kore-nonprod': { cell: 'off', since: null, reason: null } },
    asOf,
  };
}

function service(overrides: Partial<Service> = {}): Service {
  return {
    name: 'billing',
    ideas: [],
    features: [],
    uptime: { 'kore-nonprod': uptime() },
    ...overrides,
  };
}

test('a service whose fresh reading says up shows up', () => {
  expect(serviceStateOf(service(), NOW)).toBe('up');
});

test('a service whose fresh reading says down shows not up', () => {
  expect(serviceStateOf(service({ uptime: { 'kore-nonprod': uptime({ state: 'down' }) } }), NOW)).toBe('not-up');
});

test('a service with no reading shows not known and never up', () => {
  expect(serviceStateOf(service({ uptime: {} }), NOW)).toBe('not-known');
});

test('a service with an unreadable or stale reading shows not known and never up', () => {
  for (const reading of [
    uptime({ state: 'unknown' }),
    uptime({ state: 'not-measured' }),
    uptime({ asOf: STALE }),
  ]) {
    expect(serviceStateOf(service({ uptime: { 'kore-nonprod': reading } }), NOW)).toBe('not-known');
  }
});

test('a fresh bad reading wins over an unknown reading in another environment', () => {
  const both = service({
    uptime: { 'kore-nonprod': uptime({ state: 'unknown' }), 'kore-prod': uptime({ state: 'down' }) },
  });
  expect(serviceStateOf(both, NOW)).toBe('not-up');
});

test('a platform service with an off feature shows switched off even when its reading says down', () => {
  const off = service({
    platform: true,
    features: [offFeature()],
    uptime: { 'kore-nonprod': uptime({ state: 'down' }) },
  });
  expect(serviceStateOf(off, NOW)).toBe('switched-off');
});

test('a platform service with a stale off feature and a fresh up reading shows up, not switched off', () => {
  const off = service({
    platform: true,
    features: [offFeature(STALE_FEATURE)],
  });
  expect(serviceStateOf(off, NOW)).toBe('up');
});

test('a platform service with an off feature timestamped in the future and a fresh up reading shows up, not switched off', () => {
  const off = service({
    platform: true,
    features: [offFeature(FUTURE_FEATURE)],
  });
  expect(serviceStateOf(off, NOW)).toBe('up');
});

test('a platform service with a stale off feature and a fresh down reading shows not up', () => {
  const off = service({
    platform: true,
    features: [offFeature(STALE_FEATURE)],
    uptime: { 'kore-nonprod': uptime({ state: 'down' }) },
  });
  expect(serviceStateOf(off, NOW)).toBe('not-up');
});

test('a platform service with a fresh off feature and a fresh up reading still shows switched off', () => {
  const off = service({
    platform: true,
    features: [offFeature()],
  });
  expect(serviceStateOf(off, NOW)).toBe('switched-off');
});

test('a platform service with no off feature takes its state from its reading', () => {
  const down = service({
    platform: true,
    uptime: { 'kore-nonprod': uptime({ state: 'down' }) },
  });
  expect(serviceStateOf(down, NOW)).toBe('not-up');
});

test('an ordinary service with an off feature is not switched off', () => {
  const running = service({ features: [offFeature()] });
  expect(serviceStateOf(running, NOW)).toBe('up');
});

test('a live availability answer of up shows up, down or silent shows not up, and cannot tell or sign in shows not known', () => {
  const down = service({ name: 'undercurrent', uptime: {} });
  const answer = (state: 'up' | 'down' | 'cannot-tell') => ({
    kind: 'answer' as const,
    availability: { state, parts: [], checkedAt: FRESH },
  });
  expect(serviceStateOf(down, NOW, answer('up'))).toBe('up');
  expect(serviceStateOf(down, NOW, answer('down'))).toBe('not-up');
  expect(serviceStateOf(down, NOW, { kind: 'silent' })).toBe('not-up');
  expect(serviceStateOf(down, NOW, answer('cannot-tell'))).toBe('not-known');
  expect(serviceStateOf(down, NOW, { kind: 'sign-in' })).toBe('not-known');
  expect(serviceStateOf(down, NOW, { kind: 'pending' })).toBe('not-known');
});
