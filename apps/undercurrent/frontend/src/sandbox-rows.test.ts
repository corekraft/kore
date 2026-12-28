import { expect, test } from 'vitest';
import { notShownOf, shownRowsOf } from './sandbox-rows';
import type { SandboxBlock, SandboxItem } from './verdict';

const LINK = 'https://github.com/corekraft/kore/issues/9477';

function sandboxItem(index: number): SandboxItem {
  return {
    product: 'undercurrent',
    lane: 'sandbox-rows',
    sandbox: `sandbox-rows-${String(index)}`,
    state: 'working',
    link: LINK,
    observedAt: '2026-12-28T11:55:00Z',
    stale: false,
  };
}

function blockOf(total: number, shown: number): SandboxBlock {
  return { total, items: Array.from({ length: shown }, (_, index) => sandboxItem(index + 1)) };
}

test('counts the sandboxes that the screen does not show, when the total is more than the rows', () => {
  expect(notShownOf(blockOf(25, 20))).toBe(5);
});

test('counts none when the screen shows every sandbox of the total', () => {
  expect(notShownOf(blockOf(3, 3))).toBe(0);
});

test('drops a row that does not fit the layout, and counts it as a row the screen does not show', () => {
  const block: SandboxBlock = {
    total: 2,
    items: [sandboxItem(1), { ...sandboxItem(2), state: 'sleeping' }],
  };
  expect(shownRowsOf(block)).toStrictEqual([sandboxItem(1)]);
  expect(notShownOf(block)).toBe(1);
});
