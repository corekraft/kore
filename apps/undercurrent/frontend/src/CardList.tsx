import { planOf, rankServices, serviceKind, type Service as SnapshotService, type Snapshot, type SnapshotSource } from './verdict';
import { Age } from './Age';
import { isPageGrey } from './freshness';
import { Card } from './Card';
import { cardAnchor } from './card-anchor';
import { withHeartbeat, type HeartbeatView } from './heartbeat';
import { serviceStateOf, type ServiceState } from './service-state';
import { APP_NAME, SummaryBar, availabilityWord, markOf, type AvailabilityShown } from './SummaryBar';
import type { ActivationStage } from './api';
import { MandateRows } from './MandateRows';
import { LaneRows } from './LaneRows';
import { LaneSubjectRows } from './LaneSubjectRows';
import { SandboxRows } from './SandboxRows';
import { TopLine } from './TopLine';
import { ProductCard } from './ProductCard';
import { servicesOf } from './ProductServices';

function cardServiceState(
  service: SnapshotService,
  serviceStates: boolean,
  now: Date,
  shown: AvailabilityShown | null,
): ServiceState | undefined {
  if (!serviceStates) return undefined;
  const availability = service.name === APP_NAME ? shown : null;
  return serviceStateOf(service, now, availability);
}

export function CardList({
  snapshot,
  source,
  now,
  availability = null,
  heartbeat = null,
  activation = null,
  lanes = null,
  topLine = null,
  uptimeStrip = false,
  glanceStages = false,
  productCards = false,
  serviceStates = false,
}: {
  readonly snapshot: Snapshot;
  readonly source: SnapshotSource;
  readonly now: Date;
  readonly availability?: AvailabilityShown | null;
  readonly heartbeat?: HeartbeatView | null;
  readonly activation?: ActivationStage[] | null;
  readonly lanes?: { readonly failed: boolean } | null;
  readonly topLine?: { readonly failed: boolean } | null;
  readonly uptimeStrip?: boolean;
  readonly glanceStages?: boolean;
  readonly productCards?: boolean;
  readonly serviceStates?: boolean;
}) {
  const shown = availability !== null && heartbeat !== null ? withHeartbeat(availability, heartbeat) : availability;
  const stale = isPageGrey(snapshot.observedAt, now);
  const products = productCards ? (snapshot.products ?? []) : [];
  return (
    <section className="cockpit cockpit-screen" aria-label="Cockpit" data-stale={String(stale)}>
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <header className="cockpit-header">
        <h1>Cockpit</h1>
        {stale ? <span className="cockpit-stale">stale</span> : null}
        <p>
          Page <Age asOf={snapshot.generatedAt} now={now} />
        </p>
      </header>
      {topLine === null ? null : <TopLine factory={snapshot.factory} now={now} failed={topLine.failed} />}
      <SummaryBar
        snapshot={snapshot}
        now={now}
        availability={shown}
        pods={availability}
        heartbeat={heartbeat}
        serviceStates={serviceStates}
      />
      {snapshot.mandates === undefined ? null : <MandateRows mandates={snapshot.mandates} />}
      {lanes === null ? null : <LaneRows lanes={snapshot.lanes} leftOut={snapshot.lanesLeftOut} now={now} failed={lanes.failed} />}
      <LaneSubjectRows subjects={snapshot.laneSubjects} now={now} leftOut={snapshot.laneSubjectsLeftOut} />
      <SandboxRows sandboxes={snapshot.sandboxes} now={now} />
      <div className="cockpit-grid">
        {products.length > 0
          ? products.map((product) => (
              <ProductCard
                key={product.slug}
                product={product}
                services={servicesOf(product, snapshot.services)}
                now={now}
              />
            ))
          : rankServices(snapshot, now).map((service, index) => (
              <div key={index} id={cardAnchor(service.name)} className="cockpit-slot">
                <Card
                  service={service}
                  plan={planOf(snapshot, service)}
                  source={source}
                  asOf={snapshot.observedAt}
                  now={now}
                  kind={serviceKind(service, snapshot, now)}
                  pageGrey={stale}
                  availabilityWord={shown !== null && service.name === APP_NAME ? availabilityWord(shown) : null}
                  availabilityMark={service.name === APP_NAME ? markOf(shown) : undefined}
                  activation={service.name === APP_NAME ? (activation ?? undefined) : undefined}
                  uptimeStrip={uptimeStrip}
                  glanceStages={glanceStages}
                  serviceStates={serviceStates}
                  serviceState={cardServiceState(service, serviceStates, now, shown)}
                />
              </div>
            ))}
      </div>
      {snapshot.cardsLeftOut === undefined ? null : (
        <p className="card-missing">{snapshot.cardsLeftOut} services not shown</p>
      )}
    </section>
  );
}
