import type { ReactNode } from 'react';
import { Age } from './Age';
import { laneRowsOf, type BenchRow, type LaneRow } from './lane-rows';
import { Stamp } from './Stamp';
import type { Lane, LanePull } from './verdict';

export function Fact({ name, children }: { readonly name: string; readonly children: ReactNode }) {
  return (
    <div className="lane-fact">
      <span className="lane-fact-name">{name}</span>
      <span className="lane-fact-value">{children}</span>
    </div>
  );
}

function Pulls({ pulls }: { readonly pulls: readonly LanePull[] }) {
  if (pulls.length === 0) return null;
  return (
    <ul className="lane-pulls">
      {pulls.map((pull, index) => (
        <li key={index}>
          <a href={pull.url}>{pull.title}</a>
          <span>checks {pull.checks}</span>
          <span>{pull.waitingOn === null ? 'not waiting' : `waiting on ${pull.waitingOn}`}</span>
        </li>
      ))}
    </ul>
  );
}

function Writers({ writers }: { readonly writers: readonly string[] }) {
  if (writers.length === 0) return null;
  return (
    <ul className="lane-writers">
      {writers.map((writer, index) => (
        <li key={index}>{writer}</li>
      ))}
    </ul>
  );
}

function Bench({ rows }: { readonly rows: readonly BenchRow[] }) {
  if (rows.length === 0) return null;
  return (
    <table className="lane-bench">
      <caption>Bench</caption>
      <thead>
        <tr>
          <th scope="col">Row</th>
          <th scope="col">Writers</th>
          <th scope="col">Start</th>
          <th scope="col">Memory</th>
          <th scope="col">Outcome</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((bench, index) => (
          <tr key={index}>
            <td>{bench.row}</td>
            <td>{bench.writers}</td>
            <td>{bench.start}</td>
            <td>{bench.memory}</td>
            <td>{bench.outcome}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Row({ row, now }: { readonly row: LaneRow; readonly now: Date }) {
  return (
    <li className="lane-row" aria-label={row.name} data-state={row.state}>
      <div className="lane-head">
        <span className="lane-name">{row.name}</span>
        {row.silent ? <span className="lane-silent">silent</span> : null}
      </div>
      <div className="lane-facts">
        <Fact name="Goal">{row.goal}</Fact>
        <Fact name="Now">{row.now}</Fact>
        <Fact name="Blockers">{row.blockers}</Fact>
        <Fact name="Open asks">{row.asks}</Fact>
        <Fact name="Open pulls">{row.pulls.length}</Fact>
        <Fact name="Writers">{row.working}</Fact>
        <Fact name="Last activity">
          <Age asOf={row.lastActivityAt} now={now} />
        </Fact>
        <Fact name="As of">
          <Stamp asOf={row.asOf} freshness={row.freshness} now={now} />
        </Fact>
      </div>
      <Pulls pulls={row.pulls} />
      <Writers writers={row.writers} />
      <Bench rows={row.bench} />
    </li>
  );
}

function missingText(lanes: readonly Lane[] | undefined, leftOut: number): string | null {
  if (lanes === undefined) return 'no lane data';
  return lanes.length === 0 && leftOut === 0 ? 'no lanes' : null;
}

export function LaneRows({
  lanes,
  now,
  failed,
  leftOut = 0,
}: {
  readonly lanes: readonly Lane[] | undefined;
  readonly now: Date;
  readonly failed: boolean;
  readonly leftOut?: number;
}) {
  const missing = missingText(lanes, leftOut);
  return (
    <section className="lane-section" aria-label="Lanes">
      {failed ? <p className="lane-missing">The last load failed</p> : null}
      {missing === null ? null : <p className="lane-missing">{missing}</p>}
      <ul className="lane-list">
        {laneRowsOf(lanes ?? [], now, failed).map((row) => (
          <Row key={row.name} row={row} now={now} />
        ))}
      </ul>
      {leftOut > 0 ? <p className="lane-missing">Lanes left out to stay under the size limit: {leftOut}</p> : null}
    </section>
  );
}
