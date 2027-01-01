import { PROD_ENVIRONMENT, type Product, type Service } from './verdict';

export function servicesOf(product: Product, services: Service[]): Service[] {
  return services.filter((service) => {
    const domain = service.domain;
    return domain !== null && domain !== undefined && product.domains.includes(domain);
  });
}

export function ProductServices({ services }: { readonly services: Service[] }) {
  return (
    <ul className="product-services">
      {services.map((service) => {
        const reading = service.uptime[PROD_ENVIRONMENT];
        const state = reading?.state ?? 'not-measured';
        return (
          <li key={service.name} data-grey={String(reading === undefined)}>
            {service.name} {state}
          </li>
        );
      })}
    </ul>
  );
}
