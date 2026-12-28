import { isLaneSubjectGrey } from './freshness';
import type { LaneSubject, SubjectList, SubjectRequest } from './verdict';

const STATIONS = [
  ['received', 'Received'],
  ['grilling', 'Grilling'],
  ['specced', 'Specced'],
  ['delivering', 'Delivering'],
  ['live', 'Live'],
] as const;

export type ShownItem = {
  readonly title: string;
  readonly link: string;
  readonly blockerLink?: string;
  readonly blockerProduct?: string;
};

export interface StationCount {
  readonly name: string;
  readonly count: string;
}

export interface ShownRequest {
  readonly title: string;
  readonly link: string;
  readonly station: string;
  readonly sign: string;
}

export interface ShownList {
  readonly text: string;
  readonly items: readonly ShownItem[];
}

export interface LaneSubjectRow {
  readonly product: string;
  readonly observedAt: string;
  readonly grey: boolean;
  readonly stations: readonly StationCount[];
  readonly requests: readonly ShownRequest[];
  readonly currentWork: ShownList;
  readonly blockers: ShownList;
  readonly asks: ShownList;
  readonly pullRequests: ShownList;
}

export function subjectRowsOf(subjects: readonly LaneSubject[], now: Date): LaneSubjectRow[] {
  return subjects.map((subject) => ({
    product: subject.product,
    observedAt: subject.observedAt,
    grey: isLaneSubjectGrey(subject.observedAt, now),
    stations: STATIONS.map(([key, name]) => ({ name, count: String(subject.stations[key]) })),
    requests: subject.requests.map(requestOf),
    currentWork: listOf(subject.currentWork),
    blockers: listOf(subject.blockers),
    asks: listOf(subject.asks),
    pullRequests: listOf(subject.pullRequests),
  }));
}

function requestOf(request: SubjectRequest): ShownRequest {
  return { title: request.title, link: request.link, station: request.station, sign: request.sign };
}

function listOf(list: SubjectList<ShownItem> | undefined): ShownList {
  if (list === undefined) return { text: 'not known', items: [] };
  if (list.total === 0) return { text: 'none', items: [] };
  return { text: String(list.total), items: list.items };
}
