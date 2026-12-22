import { topLineOf, type TopCell } from './top-line';
import type { Factory } from './verdict';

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
      {cell.why === null ? null : <span className="top-cell-why">{cell.why}</span>}
    </li>
  );
}

export function TopLine({ factory, now, failed }: { readonly factory: Factory | undefined; readonly now: Date; readonly failed: boolean }) {
  const { cells } = topLineOf(factory, now, failed);
  return (
    <section className="top-line" aria-label="Top line">
      <ul className="top-cells">
        {cells.map((cell) => (
          <Cell key={cell.name} cell={cell} />
        ))}
      </ul>
    </section>
  );
}
