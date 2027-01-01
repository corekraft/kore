import { expect, test } from 'vitest';
import { retryFailedRead } from './query-client';

test('does not retry a failed read that has no data yet', () => {
  expect(retryFailedRead({ state: { status: 'error', data: undefined } })).toBe(false);
});
