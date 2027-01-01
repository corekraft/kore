import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import productsFixture from './fixtures/products.json';
import { ProductServices, servicesOf } from './ProductServices';
import type { Product, Service, Snapshot } from './verdict';

const SERVICES = (productsFixture as Snapshot).services;
const PRODUCTS = (productsFixture as Snapshot).products ?? [];
const CSS = readFileSync(join(import.meta.dirname, 'cockpit.css'), 'utf8');
const NOW = new Date('2026-12-16T09:00:00Z');

afterEach(() => {
  cleanup();
});

function productNamed(slug: string): Product {
  const product = PRODUCTS.find((candidate) => candidate.slug === slug);
  if (product === undefined) throw new Error(`products.json has no product ${slug}`);
  return product;
}

function productWithDomains(domains: string[]): Product {
  return { slug: 'probe', name: 'Probe', domains, lane: null };
}

function itemsOf(services: Service[], now: Date): Element[] {
  const { container } = render(<ProductServices services={services} now={now} />);
  return [...container.querySelectorAll('ul.product-services > li')];
}

test('servicesOf keeps only the services whose domain the product names', () => {
  expect(servicesOf(productNamed('flagger'), SERVICES).map((service) => service.name)).toStrictEqual(['flag-service']);
});

test('servicesOf returns the services of all the domains in the order of the services', () => {
  const product = productWithDomains(['app-flags', 'undercurrent']);
  expect(servicesOf(product, SERVICES).map((service) => service.name)).toStrictEqual(['undercurrent', 'flag-service']);
});

test('servicesOf puts a service with no domain in no list', () => {
  expect(servicesOf(productWithDomains(['delivery-probe']), SERVICES).map((service) => service.name)).toStrictEqual([]);
  const missing: Service = { ...SERVICES[0], name: 'missing-domain', domain: undefined };
  const nulled: Service = { ...SERVICES[0], name: 'null-domain', domain: null };
  expect(servicesOf(productWithDomains(['undercurrent']), [missing, nulled])).toStrictEqual([]);
});

test('servicesOf puts a service of a shared domain in both product lists', () => {
  const first = productWithDomains(['undercurrent']);
  const second = { ...productWithDomains(['undercurrent']), slug: 'second' };
  expect(servicesOf(first, SERVICES).map((service) => service.name)).toStrictEqual(['undercurrent']);
  expect(servicesOf(second, SERVICES).map((service) => service.name)).toStrictEqual(['undercurrent']);
});

test('ProductServices shows each service with its prod state and greys a service with no reading', () => {
  const { container } = render(<ProductServices services={SERVICES} now={NOW} />);
  const items = [...container.querySelectorAll('ul.product-services > li')];
  expect(items.map((item) => item.textContent)).toStrictEqual([
    'undercurrent up',
    'flag-service down',
    'kore-api no reading',
    'delivery-probe no reading',
  ]);
  expect(items.map((item) => item.getAttribute('data-grey'))).toStrictEqual(['false', 'false', 'true', 'true']);
});

test('ProductServices greys a stale up reading and shows its age, not up', () => {
  const item = itemsOf([SERVICES[0]], new Date('2026-12-16T09:30:00Z')).at(0);
  expect(item?.textContent).toBe('undercurrent stale, 31 min ago');
  expect(item?.getAttribute('data-grey')).toBe('true');
});

test('ProductServices greys a service with no reading and says no reading', () => {
  const item = itemsOf([SERVICES[2]], NOW).at(0);
  expect(item?.textContent).toBe('kore-api no reading');
  expect(item?.getAttribute('data-grey')).toBe('true');
});

test('ProductServices keeps the state of a fresh reading and does not grey it', () => {
  const item = itemsOf([SERVICES[0]], NOW).at(0);
  expect(item?.textContent).toBe('undercurrent up');
  expect(item?.getAttribute('data-grey')).toBe('false');
});

test('a grey product service has the muted colour of the grey lane rows', () => {
  expect(CSS).toContain(".cockpit-screen .product-services li[data-grey='true'] {\n  color: var(--muted);\n}");
});
