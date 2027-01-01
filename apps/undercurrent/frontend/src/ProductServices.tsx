import { ageOf } from './age';
import { freshnessOf } from './freshness';
import { PROD_ENVIRONMENT, type Product, type Service, type Uptime } from './verdict';

export function servicesOf(product: Product, services: Service[]): Service[] {
  return services.filter((service) => {
    const domain = service.domain;
    return domain !== null && domain !== undefined && product.domains.includes(domain);
  });
}

function prodReadoutOf(reading: Uptime | undefined, now: Date): { text: string; grey: boolean } {
  if (reading === undefined) return { text: 'no reading', grey: true };
  if (freshnessOf('uptime', reading.asOf, now) !== 'fresh') {
    return { text: `stale, ${ageOf(reading.asOf, now)}`, grey: true };
  }
  return { text: reading.state, grey: false };
}

export function ProductServices({ services, now }: { readonly services: Service[]; readonly now: Date }) {
  return (
    <ul className="product-services">
      {services.map((service) => {
        const readout = prodReadoutOf(service.uptime[PROD_ENVIRONMENT], now);
        return (
          <li key={service.name} data-grey={String(readout.grey)}>
            {service.name} {readout.text}
          </li>
        );
      })}
    </ul>
  );
}
