import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { checkSnapshot } from './snapshot-check';

type Json = Record<string, unknown>;

const FIXTURES = join(import.meta.dirname, '..', '..', 'schema', 'fixtures');
const ALL_WELL = JSON.parse(readFileSync(join(FIXTURES, 'all-well.json'), 'utf8')) as Json;
const SUBJECT = JSON.parse(readFileSync(join(FIXTURES, 'lane-subject', 'subject-with-lists.json'), 'utf8')) as Json;

function withSubjects(subjects: Json[]): string {
  return JSON.stringify({ ...ALL_WELL, laneSubjects: subjects });
}

function changedSubject(mutate: (subject: Json) => void): string {
  const subject = structuredClone(SUBJECT);
  mutate(subject);
  return withSubjects([subject]);
}

function listOf(subject: Json, name: string): Json {
  return subject[name] as Json;
}

function itemOf(subject: Json, name: string): Json {
  return (listOf(subject, name).items as Json[])[0];
}

function pathsOf(text: string): string[] {
  return checkSnapshot(text).map((refusal) => refusal.path);
}

test('accepts a snapshot with a lane subject that carries the four lists and fieldsReadAt, and a snapshot with no list', () => {
  expect(checkSnapshot(withSubjects([SUBJECT]))).toStrictEqual([]);
  expect(checkSnapshot(JSON.stringify(ALL_WELL))).toStrictEqual([]);
});

test('refuses a lane subject with an unknown field, and names its place', () => {
  expect(pathsOf(changedSubject((subject) => { subject.colour = 'red'; }))).toStrictEqual(['$.laneSubjects[0].colour']);
});

test('refuses a list that is present with no fieldsReadAt, and names fieldsReadAt', () => {
  expect(pathsOf(changedSubject((subject) => { delete subject.fieldsReadAt; }))).toStrictEqual(['$.laneSubjects[0].fieldsReadAt']);
});

test('refuses a fieldsReadAt with an offset instead of Z, and names fieldsReadAt', () => {
  expect(pathsOf(changedSubject((subject) => { subject.fieldsReadAt = '2026-12-23T05:58:00+01:00'; }))).toStrictEqual([
    '$.laneSubjects[0].fieldsReadAt',
  ]);
});

test('refuses an item with no link, and names the link of that item', () => {
  expect(pathsOf(changedSubject((subject) => { delete itemOf(subject, 'currentWork').link; }))).toStrictEqual([
    '$.laneSubjects[0].currentWork.items[0].link',
  ]);
});

test('refuses a blocker list of six items, one over its limit of five, and names the items', () => {
  const blocker = itemOf(SUBJECT, 'blockers');
  expect(
    pathsOf(
      changedSubject((subject) => {
        subject.blockers = { total: 6, items: Array.from({ length: 6 }, () => structuredClone(blocker)) };
      }),
    ),
  ).toStrictEqual(['$.laneSubjects[0].blockers.items']);
});

test('refuses an item title of 81 characters, and names the title', () => {
  expect(
    pathsOf(
      changedSubject((subject) => {
        itemOf(subject, 'pullRequests').title = 'x'.repeat(81);
      }),
    ),
  ).toStrictEqual(['$.laneSubjects[0].pullRequests.items[0].title']);
});

test('refuses a blocker product that is not a slug, and names it', () => {
  expect(
    pathsOf(
      changedSubject((subject) => {
        itemOf(subject, 'blockers').blockerProduct = 'Under Current';
      }),
    ),
  ).toStrictEqual(['$.laneSubjects[0].blockers.items[0].blockerProduct']);
});

test('refuses a request link that is not an issue or pull of the kore repository, and names the link', () => {
  expect(
    pathsOf(
      changedSubject((subject) => {
        (subject.requests as Json[])[0].link = 'https://github.com/other/kore/issues/1';
      }),
    ),
  ).toStrictEqual(['$.laneSubjects[0].requests[0].link']);
});

test('refuses each forbidden form in an item title, at the path of the title', () => {
  for (const form of ['ghp_', '/home/']) {
    const paths = pathsOf(
      changedSubject((subject) => {
        itemOf(subject, 'pullRequests').title = `note ${form} here`;
      }),
    );
    expect(paths, `${form} in an item title was not refused`).toContain('$.laneSubjects[0].pullRequests.items[0].title');
  }
});

test('accepts laneSubjectsLeftOut as a whole number of 1 or more, and refuses zero, with the field named', () => {
  const withLeftOut = (value: unknown) => JSON.stringify({ ...ALL_WELL, laneSubjects: [SUBJECT], laneSubjectsLeftOut: value });
  expect(checkSnapshot(withLeftOut(2))).toStrictEqual([]);
  expect(pathsOf(withLeftOut(0))).toStrictEqual(['$.laneSubjectsLeftOut']);
});
