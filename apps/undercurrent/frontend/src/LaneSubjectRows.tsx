import { Fact } from './LaneRows';
import { subjectRowsOf, type LaneSubjectRow, type ShownItem, type ShownList, type ShownRequest } from './lane-subject-rows';
import { Stamp } from './Stamp';
import type { LaneSubject } from './verdict';

function Requests({ requests }: { readonly requests: readonly ShownRequest[] }) {
  if (requests.length === 0) return null;
  return (
    <ul className="lane-subject-requests">
      {requests.map((request, index) => (
        <li key={index}>
          <a href={request.link}>{request.title}</a>
          <span>{request.station}</span>
          <span>sign {request.sign}</span>
        </li>
      ))}
    </ul>
  );
}

function Items({ list, name }: { readonly list: ShownList; readonly name: string }) {
  if (list.items.length === 0) return null;
  return (
    <ul className="lane-subject-items" aria-label={name}>
      {list.items.map((item: ShownItem, index) => (
        <li key={index}>
          <a href={item.link}>{item.title}</a>
          {item.blockerProduct === undefined || item.blockerLink === undefined ? null : (
            <a href={item.blockerLink}>waiting on {item.blockerProduct}</a>
          )}
        </li>
      ))}
    </ul>
  );
}

function Row({ row, now }: { readonly row: LaneSubjectRow; readonly now: Date }) {
  return (
    <li className="lane-row" aria-label={row.product} data-state={row.grey ? 'grey' : 'ok'}>
      <div className="lane-head">
        <span className="lane-name">{row.product}</span>
        {row.grey ? <span className="lane-silent">silent</span> : null}
      </div>
      <div className="lane-facts">
        <Fact name="Reported">
          <Stamp asOf={row.observedAt} freshness={row.grey ? 'stale' : 'fresh'} now={now} />
        </Fact>
        {row.stations.map((station) => (
          <Fact key={station.name} name={station.name}>
            {station.count}
          </Fact>
        ))}
        <Fact name="Current work">{row.currentWork.text}</Fact>
        <Fact name="Blockers">{row.blockers.text}</Fact>
        <Fact name="Open asks">{row.asks.text}</Fact>
        <Fact name="Open pulls">{row.pullRequests.text}</Fact>
      </div>
      <Requests requests={row.requests} />
      <Items list={row.currentWork} name="Current work items" />
      <Items list={row.blockers} name="Blocker items" />
      <Items list={row.asks} name="Ask items" />
      <Items list={row.pullRequests} name="Pull request items" />
    </li>
  );
}

export function LaneSubjectRows({
  subjects,
  now,
  leftOut = 0,
}: {
  readonly subjects: readonly LaneSubject[] | undefined;
  readonly now: Date;
  readonly leftOut?: number;
}) {
  const shown = subjects ?? [];
  if (shown.length === 0 && leftOut === 0) return null;
  return (
    <section className="lane-section lane-subjects" aria-label="Lane subjects">
      <ul className="lane-list">
        {subjectRowsOf(shown, now).map((row) => (
          <Row key={row.product} row={row} now={now} />
        ))}
      </ul>
      {leftOut > 0 ? <p className="lane-missing">Lane subjects left out to stay under the size limit: {leftOut}</p> : null}
    </section>
  );
}
