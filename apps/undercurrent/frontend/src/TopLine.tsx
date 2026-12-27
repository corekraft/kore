import { topLineOf, type TopCell, type TopLink } from './top-line';
import type { Factory, FactoryOwnerItem } from './verdict';

function Items({ items }: { readonly items: readonly FactoryOwnerItem[] }) {
  if (items.length === 0) return null;
  return (
    <ul className="top-items">
      {items.map((item, index) => (
        <li key={index}>{item.url === null ? <span>{item.text}</span> : <a href={item.url}>{item.text}</a>}</li>
      ))}
    </ul>
  );
}

function Links({ links }: { readonly links: readonly TopLink[] }) {
  if (links.length === 0) return null;
  return (
    <span className="top-links">
      {links.map((link) => (
        <span key={link.text} className="top-link">
          <a href={link.url}>{link.text}</a>
          {link.age === null ? null : <span className="top-link-age">{link.age}</span>}
        </span>
      ))}
    </span>
  );
}

function Cell({ cell }: { readonly cell: TopCell }) {
  return (
    <li className="top-cell" aria-label={cell.name} data-state={cell.state}>
      <span className="top-cell-name">{cell.name}</span>
      {cell.value === null ? null : <span className="top-cell-value">{cell.value}</span>}
      {cell.details.map((detail, index) => (
        <span key={index} className="top-cell-detail">
          {detail}
        </span>
      ))}
      <Links links={cell.links} />
      <Items items={cell.items} />
      {cell.why === null ? null : <span className="top-cell-why">{cell.why}</span>}
    </li>
  );
}

export function TopLine({ factory, now, failed }: { readonly factory: Factory | undefined; readonly now: Date; readonly failed: boolean }) {
  const { cells, totals } = topLineOf(factory, now, failed);
  return (
    <section className="top-line" aria-label="Top line">
      <ul className="top-cells">
        {cells.map((cell) => (
          <Cell key={cell.name} cell={cell} />
        ))}
      </ul>
      <ul className="top-totals" aria-label="Totals">
        {totals.map((cell) => (
          <Cell key={cell.name} cell={cell} />
        ))}
      </ul>
    </section>
  );
}
