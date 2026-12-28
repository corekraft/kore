import { Fact } from './LaneRows';
import { notShownOf, shownRowsOf } from './sandbox-rows';
import { Stamp } from './Stamp';
import type { SandboxBlock, SandboxItem } from './verdict';

function Row({ item, now }: { readonly item: SandboxItem; readonly now: Date }) {
  return (
    <li className="lane-row" aria-label={item.sandbox} data-state={item.stale ? 'grey' : 'ok'}>
      <div className="lane-head">
        <span className="lane-name">{item.sandbox}</span>
        {item.stale ? <span className="lane-silent">silent</span> : null}
      </div>
      <div className="lane-facts">
        <Fact name="Lane">{item.lane}</Fact>
        <Fact name="Ticket">
          <a href={item.link}>{item.link}</a>
        </Fact>
        <Fact name="State">{item.state}</Fact>
        <Fact name="Reported">
          <Stamp asOf={item.observedAt} freshness={item.stale ? 'stale' : 'fresh'} now={now} />
        </Fact>
      </div>
    </li>
  );
}

export function SandboxRows({
  sandboxes,
  now,
}: {
  readonly sandboxes: SandboxBlock | undefined;
  readonly now: Date;
}) {
  if (sandboxes === undefined) return null;
  const shown = shownRowsOf(sandboxes);
  const notShown = notShownOf(sandboxes);
  if (shown.length === 0 && notShown === 0) return null;
  return (
    <section className="lane-section sandboxes" aria-label="Sandboxes">
      <h2 className="lane-section-title">Sandboxes</h2>
      <ul className="lane-list">
        {shown.map((item) => (
          <Row key={`${item.product}/${item.sandbox}`} item={item} now={now} />
        ))}
      </ul>
      {notShown > 0 ? <p className="lane-missing">Sandboxes not shown on this screen: {notShown}</p> : null}
    </section>
  );
}
