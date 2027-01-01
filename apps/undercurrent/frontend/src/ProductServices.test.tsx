import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import productsFixture from './fixtures/products.json';
import { ProductServices, servicesOf } from './ProductServices';
import type { Product, Service, Snapshot } from './verdict';

const SERVICES = (productsFixture as Snapshot).services;
const PRODUCTS = (productsFixture as Snapshot).products ?? [];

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
  const { container } = render(<ProductServices services={SERVICES} />);
  const items = [...container.querySelectorAll('ul.product-services > li')];
  expect(items.map((item) => item.textContent)).toStrictEqual([
    'undercurrent up',
    'flag-service down',
    'kore-api not-measured',
    'delivery-probe not-measured',
  ]);
  expect(items.map((item) => item.getAttribute('data-grey'))).toStrictEqual(['false', 'false', 'true', 'true']);
});
