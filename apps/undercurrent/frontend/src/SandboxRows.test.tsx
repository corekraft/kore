import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { SandboxRows } from './SandboxRows';
import type { SandboxBlock, SandboxItem } from './verdict';

const NOW = new Date('2026-12-28T12:00:00Z');
const LINK = 'https://github.com/corekraft/kore/issues/9477';

afterEach(() => {
  cleanup();
});

function item(overrides: Partial<SandboxItem> = {}): SandboxItem {
  return {
    product: 'undercurrent',
    lane: 'sandbox-rows',
    sandbox: 'sandbox-rows-1',
    state: 'working',
    link: LINK,
    observedAt: '2026-12-28T11:55:00Z',
    stale: false,
    ...overrides,
  };
}

function block(items: SandboxItem[], total = items.length): SandboxBlock {
  return { total, items };
}

test('shows each row with its sandbox, its lane, its ticket as a link, its state and the time of its report', () => {
  render(<SandboxRows sandboxes={block([item()])} now={NOW} />);

  expect(screen.getByLabelText('Sandboxes')).toBeTruthy();
  expect(screen.getByText('sandbox-rows-1')).toBeTruthy();
  expect(screen.getByText('sandbox-rows')).toBeTruthy();
  expect(screen.getByText('working')).toBeTruthy();
  expect(screen.getByText('Reported')).toBeTruthy();
  const ticket = screen.getByRole('link');
  expect(ticket.getAttribute('href')).toBe(LINK);
});

test('marks a row that has been silent for 90 minutes grey, with the word silent', () => {
  const { container } = render(
    <SandboxRows sandboxes={block([item({ sandbox: 'sandbox-rows-2', stale: true })])} now={NOW} />,
  );

  expect(container.querySelector('[data-state="grey"]')).not.toBeNull();
  expect(screen.getByText('silent')).toBeTruthy();
});

test('shows no silent word and no grey state for a row that reported recently', () => {
  const { container } = render(<SandboxRows sandboxes={block([item()])} now={NOW} />);

  expect(container.querySelector('[data-state="grey"]')).toBeNull();
  expect(screen.queryByText('silent')).toBeNull();
});

test('says how many sandboxes the screen does not show, when the total is more than the rows', () => {
  const items = Array.from({ length: 20 }, (_, index) => item({ sandbox: `sandbox-rows-${String(index + 1)}` }));
  render(<SandboxRows sandboxes={block(items, 25)} now={NOW} />);

  expect(screen.getByText('Sandboxes not shown on this screen: 5')).toBeTruthy();
});

test('drops a row that does not fit the layout, keeps the others, and counts the dropped row as not shown', () => {
  render(
    <SandboxRows
      sandboxes={block([item(), item({ sandbox: 'sandbox-rows-2', state: 'sleeping' })], 2)}
      now={NOW}
    />,
  );

  expect(screen.getByText('sandbox-rows-1')).toBeTruthy();
  expect(screen.queryByText('sandbox-rows-2')).toBeNull();
  expect(screen.getByText('Sandboxes not shown on this screen: 1')).toBeTruthy();
});

test('shows nothing when the snapshot has no sandboxes block', () => {
  const { container } = render(<SandboxRows sandboxes={undefined} now={NOW} />);

  expect(container.innerHTML).toBe('');
});
