import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import productsFixture from './fixtures/products.json';
import { ProductCard } from './ProductCard';
import { servicesOf } from './ProductServices';
import type { Product, Service, Snapshot } from './verdict';

const NOW = new Date('2026-12-16T09:00:00Z');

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

function fixtureServices(): Service[] {
  return (productsFixture as Snapshot).services;
}

test('the card of the first product shows its name and one chip for each domain, in order', () => {
  const { container } = render(<ProductCard product={productAt(0)} now={NOW} />);
  expect(container.textContent).toContain('Undercurrent: the factory view');
  expect(chipTexts(container)).toStrictEqual(['undercurrent', 'kore-api', 'factory']);
});

test('the card of the second product shows its name and its one domain chip', () => {
  const { container } = render(<ProductCard product={productAt(1)} now={NOW} />);
  expect(container.textContent).toContain('Flagger');
  expect(chipTexts(container)).toStrictEqual(['app-flags']);
});

test('a product with no domain shows no chip', () => {
  const { container } = render(<ProductCard product={{ slug: 'bare', name: 'Bare', domains: [], lane: null }} now={NOW} />);
  expect(container.textContent).toContain('Bare');
  expect(chipTexts(container)).toStrictEqual([]);
});

test('the card of the second product shows its fresh lane line with three parts that are not grey', () => {
  const { container } = render(<ProductCard product={productAt(1)} now={NOW} />);
  const line = container.querySelector('p.lane-line');
  expect(line?.textContent).toBe('4 working · 1 blocked · $12 today');
  expect(line?.querySelectorAll('span[data-grey="false"]')).toHaveLength(3);
  expect(line?.querySelectorAll('span[data-grey="true"]')).toHaveLength(0);
});

test('the card of the first product shows no lane data as one grey part', () => {
  const { container } = render(<ProductCard product={productAt(0)} now={NOW} />);
  const line = container.querySelector('p.lane-line');
  expect(line?.textContent).toBe('no lane data');
  expect(line?.querySelectorAll('span[data-grey="true"]')).toHaveLength(1);
});

test('the card of the second product shows one service of its domain with its prod state', () => {
  const product = productAt(1);
  const { container } = render(
    <ProductCard product={product} services={servicesOf(product, fixtureServices())} now={NOW} />,
  );
  const items = [...container.querySelectorAll('ul.product-services > li')];
  expect(items.map((item) => item.textContent)).toStrictEqual(['flag-service down']);
});

test('the card of the first product shows its two services and greys the one with no prod reading', () => {
  const product = productAt(0);
  const { container } = render(
    <ProductCard product={product} services={servicesOf(product, fixtureServices())} now={NOW} />,
  );
  const items = [...container.querySelectorAll('ul.product-services > li')];
  expect(items.map((item) => item.textContent)).toStrictEqual(['undercurrent up', 'kore-api not-measured']);
  expect(items.map((item) => item.getAttribute('data-grey'))).toStrictEqual(['false', 'true']);
});
