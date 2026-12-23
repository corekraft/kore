import type { Product } from './verdict';

export function ProductCard({ product }: { readonly product: Product }) {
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
    </article>
  );
}
