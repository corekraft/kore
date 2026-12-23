import { ageOf } from './age';
import { isFactoryStale } from './freshness';
import type { Factory, FactoryEnvironmentState, FactoryMainState, FactoryOwnerItem, FactoryTotals } from './verdict';

export type TopState = 'good' | 'bad' | 'plain' | 'grey';

export interface TopLink {
  readonly text: string;
  readonly url: string;
  readonly age: string | null;
}

export interface TopCell {
  readonly name: string;
  readonly state: TopState;
  readonly value: string | null;
  readonly details: readonly string[];
  readonly items: readonly FactoryOwnerItem[];
  readonly links: readonly TopLink[];
  readonly why: string | null;
}

export interface TopLineView {
  readonly cells: readonly TopCell[];
  readonly totals: readonly TopCell[];
}

interface Content {
  readonly state: TopState;
  readonly value: string | null;
  readonly details?: readonly string[];
  readonly items?: readonly FactoryOwnerItem[];
  readonly links?: readonly TopLink[];
}

type Read = (factory: Factory, now: Date) => Content;

const MAIN_STATE: Record<FactoryMainState, TopState> = { green: 'good', red: 'bad', unknown: 'grey' };
const ENVIRONMENT_STATE: Record<FactoryEnvironmentState, TopState> = { up: 'good', down: 'bad', unknown: 'grey' };

const CELLS: readonly (readonly [string, Read])[] = [
  ['main', mainOf],
  ['nonprod', (factory) => environmentOf(factory.envs.nonprod)],
  ['prod', (factory) => environmentOf(factory.envs.prod)],
  ['release', releaseOf],
  ['waiting on the owner', ownerOf],
];

const TOTALS: readonly (readonly [string, Read])[] = [
  ['open pulls', ({ totals }) => openPullsOf(totals)],
  ['merged in the last 24 hours', ({ totals }) => plain(String(totals.merged24h))],
  ['open tickets by tier', ({ totals }) => listed(totals.ticketsByTier.map(({ tier, open }) => `${tier}: ${String(open)}`))],
  ['hc terminals', ({ totals }) => listed(totals.terminals.map(terminalText))],
];

export function topLineOf(factory: Factory | undefined, now: Date, failed: boolean): TopLineView {
  const why = whyGrey(factory, now, failed);
  const cellOf = ([name, read]: readonly [string, Read]): TopCell => {
    const content: Content = factory === undefined ? { state: 'grey', value: null } : read(factory, now);
    return { details: [], items: [], links: [], ...content, name, why, state: why === null ? content.state : 'grey' };
  };
  return { cells: CELLS.map(cellOf), totals: TOTALS.map(cellOf) };
}

function whyGrey(factory: Factory | undefined, now: Date, failed: boolean): string | null {
  if (failed) return 'the last load failed';
  if (factory === undefined) return 'no factory data';
  return factory.stale || isFactoryStale(factory.asOf, now) ? 'stale factory record' : null;
}

function mainOf({ main }: Factory, now: Date): Content {
  const links = [
    ...runLink('full run', main.fullRunUrl, main.fullRunCompletedAt ?? null, now),
    ...runLink('push run', main.pushRunUrl, null, now),
  ];
  return { state: MAIN_STATE[main.state], value: main.state, links };
}

function runLink(text: string, url: string | null, completedAt: string | null, now: Date): TopLink[] {
  if (url === null) return [];
  return [{ text, url, age: completedAt === null ? null : ageOf(completedAt, now) }];
}

function environmentOf(state: FactoryEnvironmentState): Content {
  return { state: ENVIRONMENT_STATE[state], value: state };
}

function releaseOf({ release }: Factory): Content {
  return release === null ? { state: 'grey', value: 'not known' } : plain(release);
}

function ownerOf({ owner }: Factory): Content {
  return { ...plain(String(owner.length)), items: owner };
}

function openPullsOf(totals: FactoryTotals): Content {
  return { ...plain(String(totals.openPulls)), details: [`${String(totals.openPullsOver2h)} older than 2 hours`] };
}

function terminalText({ host, live, working }: FactoryTotals['terminals'][number]): string {
  return `${host}: ${String(live)} live, ${String(working)} working`;
}

function plain(value: string): Content {
  return { state: 'plain', value };
}

function listed(details: readonly string[]): Content {
  return details.length === 0 ? plain('none') : { state: 'plain', value: null, details };
}
