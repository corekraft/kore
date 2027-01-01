import { QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { BoardView } from './BoardView';
import { CardList } from './CardList';
import { readActivation, readAvailability, readCockpitSnapshot, readOnFlags, type CockpitReading } from './api';
import {
  COCKPIT_FACTORY_FLAG,
  COCKPIT_GLANCE_STAGES_FLAG,
  COCKPIT_LANES_FLAG,
  COCKPIT_PLATFORM_CARDS_FLAG,
  COCKPIT_PRODUCT_CARD_FLAG,
  COCKPIT_SCREEN_FLAG,
  COCKPIT_UPTIME_STRIP_FLAG,
  FLAGS_KEY,
  SESSION_END_FLAG,
} from './flags';
import { LaneRows } from './LaneRows';
import { Ribbon } from './Ribbon';
import { SessionEnded } from './SessionEnded';
import { TopLine } from './TopLine';
import { createQueryClient, retryFailedRead } from './query-client';
import { HEARTBEAT_FLAG } from './heartbeat';
import { useHeartbeat } from './use-heartbeat';
import { SignOut } from './SignOut';
import { useSession } from './use-session';

const COCKPIT_KEY = ['cockpit-snapshot'] as const;
const AVAILABILITY_KEY = ['cockpit-availability'] as const;
const ACTIVATION_KEY = ['cockpit-activation'] as const;
const AVAILABILITY_FLAG = 'undercurrent.cockpit-availability';
const ACTIVATION_FLAG = 'undercurrent.cockpit-activation-source';
const AVAILABILITY_EVERY_MS = 30_000;
const COCKPIT_EVERY_MS = 60_000;
const PENDING_AVAILABILITY = { kind: 'pending' } as const;

const currentFetch = (): typeof fetch => globalThis.fetch;

function useOnFlags(): readonly string[] {
  const { data: onFlags = [] } = useQuery({
    queryKey: FLAGS_KEY,
    queryFn: () => readOnFlags(globalThis.fetch),
    refetchInterval: retryFailedRead,
  });
  return onFlags;
}

function useCockpit() {
  const client = useQueryClient();
  const onFlags = useOnFlags();
  const cockpitOn = onFlags.includes(COCKPIT_SCREEN_FLAG);
  const availabilityOn = onFlags.includes(AVAILABILITY_FLAG);
  const heartbeat = useHeartbeat(
    cockpitOn && availabilityOn && onFlags.includes(HEARTBEAT_FLAG),
    currentFetch,
    onFlags.includes(SESSION_END_FLAG),
  );
  const { data: reading, isError: readingFailed } = useQuery({
    queryKey: COCKPIT_KEY,
    queryFn: async () => {
      const next = await readCockpitSnapshot(globalThis.fetch);
      if (next.kind === 'refused' && client.getQueryData<CockpitReading>(COCKPIT_KEY)?.kind === 'shown') throw new Error(next.message);
      return next;
    },
    enabled: cockpitOn,
    refetchInterval: COCKPIT_EVERY_MS,
  });
  const { data: availability } = useQuery({
    queryKey: AVAILABILITY_KEY,
    queryFn: () => readAvailability(globalThis.fetch),
    enabled: availabilityOn,
    refetchInterval: AVAILABILITY_EVERY_MS,
  });
  const activationOn = onFlags.includes(ACTIVATION_FLAG);
  const { data: activation } = useQuery({
    queryKey: ACTIVATION_KEY,
    queryFn: () => readActivation(globalThis.fetch),
    enabled: cockpitOn && activationOn,
    refetchInterval: COCKPIT_EVERY_MS,
  });
  const loadState = { failed: readingFailed || reading?.kind === 'refused' };
  return {
    cockpitOn,
    reading,
    lanes: cockpitOn && onFlags.includes(COCKPIT_LANES_FLAG) ? loadState : null,
    topLine: cockpitOn && onFlags.includes(COCKPIT_FACTORY_FLAG) ? loadState : null,
    uptimeStrip: cockpitOn && onFlags.includes(COCKPIT_UPTIME_STRIP_FLAG),
    glanceStages: cockpitOn && onFlags.includes(COCKPIT_GLANCE_STAGES_FLAG),
    productCards: cockpitOn && onFlags.includes(COCKPIT_PRODUCT_CARD_FLAG),
    serviceStates: cockpitOn && onFlags.includes(COCKPIT_PLATFORM_CARDS_FLAG),
    heartbeat,
    availability: availabilityOn ? (availability ?? PENDING_AVAILABILITY) : null,
    activation: cockpitOn && activationOn ? (activation ?? []) : null,
  };
}

function Refusal({ reading }: { readonly reading: CockpitReading | undefined }) {
  if (reading?.kind !== 'refused') return null;
  return <p role="alert">The cockpit snapshot was refused: {reading.message}</p>;
}

function FailedBlocks({ topLine, lanes }: { readonly topLine: boolean; readonly lanes: boolean }) {
  if (!topLine && !lanes) return null;
  return (
    <div className="cockpit-screen">
      {topLine ? <TopLine factory={undefined} now={new Date()} failed /> : null}
      {lanes ? <LaneRows lanes={undefined} now={new Date()} failed /> : null}
    </div>
  );
}

function Screen() {
  const {
    cockpitOn,
    reading,
    availability,
    heartbeat,
    activation,
    lanes,
    topLine,
    uptimeStrip,
    glanceStages,
    productCards,
    serviceStates,
  } = useCockpit();
  if (cockpitOn && reading?.kind === 'shown') {
    return (
      <CardList
        snapshot={reading.snapshot}
        source={reading.source}
        now={new Date()}
        availability={availability}
        heartbeat={heartbeat}
        activation={activation}
        lanes={lanes}
        topLine={topLine}
        uptimeStrip={uptimeStrip}
        glanceStages={glanceStages}
        productCards={productCards}
        serviceStates={serviceStates}
      />
    );
  }
  return (
    <>
      <Ribbon />
      {cockpitOn ? <Refusal reading={reading} /> : null}
      <FailedBlocks topLine={topLine?.failed === true} lanes={lanes?.failed === true} />
      <BoardView />
    </>
  );
}

function Page() {
  const onFlags = useOnFlags();
  const session = useSession(onFlags.includes(SESSION_END_FLAG), onFlags.includes(COCKPIT_SCREEN_FLAG), currentFetch);
  if (session.over !== null) return <SessionEnded message={session.over} />;
  return (
    <>
      {session.signedIn ? <SignOut failed={session.signOutFailed} onSignOut={session.signOut} /> : null}
      <Screen />
    </>
  );
}

export function App() {
  const [client] = useState(createQueryClient);
  return (
    <QueryClientProvider client={client}>
      <Page />
    </QueryClientProvider>
  );
}
