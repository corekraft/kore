import { Fragment } from 'react';
import { laneLine } from './lane-line';
import { ProductServices } from './ProductServices';
import type { Product, Service } from './verdict';

export function ProductCard({
  product,
  services = [],
  now,
}: {
  readonly product: Product;
  readonly services?: Service[];
  readonly now: Date;
}) {
  return (
    <article className="product-card" data-product={product.slug}>
      <h2>{product.name}</h2>
      <ul className="product-domains">
        {product.domains.map((domain) => (
          <li key={domain}>
            <span className="chip" data-domain={domain}>
              {domain}
            </span>
          </li>
        ))}
      </ul>
      <p className="lane-line">
        {laneLine(product.lane, now).map((part, index) => (
          <Fragment key={`${part.text}-${String(index)}`}>
            {index === 0 ? null : ' · '}
            <span data-grey={String(part.grey)}>{part.text}</span>
          </Fragment>
        ))}
      </p>
      <ProductServices services={services} now={now} />
    </article>
  );
}
