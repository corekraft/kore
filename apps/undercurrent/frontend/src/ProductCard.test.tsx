import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import productsFixture from './fixtures/products.json';
import { ProductCard } from './ProductCard';
import type { Product, Snapshot } from './verdict';

afterEach(() => {
  cleanup();
});

function productAt(index: number): Product {
  const product = (productsFixture as Snapshot).products?.at(index);
  if (product === undefined) throw new Error(`products.json has no product at index ${String(index)}`);
  return product;
}

function chipTexts(container: HTMLElement): string[] {
  return [...container.querySelectorAll('[data-domain]')].map((chip) => chip.textContent);
}

test('the card of the first product shows its name and one chip for each domain, in order', () => {
  const { container } = render(<ProductCard product={productAt(0)} />);
  expect(container.textContent).toContain('Undercurrent: the factory view');
  expect(chipTexts(container)).toStrictEqual(['undercurrent', 'kore-api', 'factory']);
});

test('the card of the second product shows its name and its one domain chip', () => {
  const { container } = render(<ProductCard product={productAt(1)} />);
  expect(container.textContent).toContain('Flagger');
  expect(chipTexts(container)).toStrictEqual(['app-flags']);
});

test('a product with no domain shows no chip', () => {
  const { container } = render(<ProductCard product={{ slug: 'bare', name: 'Bare', domains: [], lane: null }} />);
  expect(container.textContent).toContain('Bare');
  expect(chipTexts(container)).toStrictEqual([]);
});
