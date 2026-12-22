import { freshnessOf } from './freshness';
import type { Factory, FactoryEnvironmentState, FactoryMainState } from './verdict';

export type TopState = 'good' | 'bad' | 'plain' | 'grey';

export interface TopCell {
  readonly name: string;
  readonly state: TopState;
  readonly value: string | null;
  readonly details: readonly string[];
  readonly why: string | null;
}

export interface TopLineView {
  readonly cells: readonly TopCell[];
}

interface Content {
  readonly state: TopState;
  readonly value: string | null;
  readonly details?: readonly string[];
}

type Read = (factory: Factory) => Content;

const MAIN_STATE: Record<FactoryMainState, TopState> = { green: 'good', red: 'bad', unknown: 'grey' };
const ENVIRONMENT_STATE: Record<FactoryEnvironmentState, TopState> = { up: 'good', down: 'bad', unknown: 'grey' };

const CELLS: readonly (readonly [string, Read])[] = [
  ['main', mainOf],
  ['nonprod', (factory) => environmentOf(factory.envs.nonprod)],
  ['prod', (factory) => environmentOf(factory.envs.prod)],
  ['release', releaseOf],
];

export function topLineOf(factory: Factory | undefined, now: Date, failed: boolean): TopLineView {
  const why = whyGrey(factory, now, failed);
  const cellOf = ([name, read]: readonly [string, Read]): TopCell => {
    const content: Content = factory === undefined ? { state: 'grey', value: null } : read(factory);
    return { details: [], ...content, name, why, state: why === null ? content.state : 'grey' };
  };
  return { cells: CELLS.map(cellOf) };
}

function whyGrey(factory: Factory | undefined, now: Date, failed: boolean): string | null {
  if (failed) return 'the last load failed';
  if (factory === undefined) return 'no factory data';
  return factory.stale || freshnessOf('idea', factory.asOf, now) !== 'fresh' ? 'stale factory record' : null;
}

function mainOf({ main }: Factory): Content {
  return {
    state: MAIN_STATE[main.state],
    value: main.state,
    details: [runOf('full run', main.fullRun), runOf('push run', main.pushRun)],
  };
}

function runOf(words: string, id: string | null): string {
  return id === null ? `${words} not known` : words;
}

function environmentOf(state: FactoryEnvironmentState): Content {
  return { state: ENVIRONMENT_STATE[state], value: state };
}

function releaseOf({ release }: Factory): Content {
  return release === null ? { state: 'grey', value: 'not known' } : plain(release);
}

function plain(value: string): Content {
  return { state: 'plain', value };
}
