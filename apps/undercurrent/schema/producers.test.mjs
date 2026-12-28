import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const scannedRoots = ['bff', 'frontend'];
const skippedDirectories = new Set(['node_modules', 'dist', 'build', 'out', 'bin', '.gradle', '.git']);
const sourceFile = /\.(kt|kts|ts|tsx|js|jsx|mjs|java)$/;

const buildsSnapshotBody = /["']?\b(schemaVersion|generatedAt|observedAt)\b["']?\s*(:(?!\s*(string|number|boolean)\b)|=(?!=))/;

const readerFixtures = new Set([
  'frontend/src/verdict.test.ts',
  'frontend/src/CardList.test.tsx',
  'frontend/src/snapshot-check.test.ts',
  'frontend/src/snapshot-check.ts',
  'frontend/src/LaneSubjectRows.test.tsx',
  'frontend/src/lane-subject-rows.test.ts',
  'frontend/src/lane-subject-rows.ts',
  'bff/src/main/kotlin/dev/kore/bff/registration/RegistrationRecord.kt',
  'bff/src/test/kotlin/dev/kore/bff/cockpit/SchemaCheckLaneSubjectsTest.kt',
  'bff/src/test/kotlin/dev/kore/bff/cockpit/SnapshotLaneSubjectsTest.kt',
  'bff/src/test/kotlin/dev/kore/bff/cockpit/SnapshotRouteTest.kt',
  'bff/src/test/kotlin/dev/kore/bff/cockpit/SnapshotEveryBlockTest.kt',
  'bff/src/test/kotlin/dev/kore/bff/registration/RegistrationCheckTest.kt',
  'bff/src/test/kotlin/dev/kore/bff/registration/RegistrationRecordAppenderTest.kt',
  'bff/src/test/kotlin/dev/kore/bff/registration/RegistrationRecordKeysTest.kt',
  'bff/src/test/kotlin/dev/kore/bff/registration/RegistrationRouteTest.kt',
  'bff/src/test/kotlin/dev/kore/bff/registration/RegistrationToSnapshotTest.kt',
  'bff/src/main/kotlin/dev/kore/bff/cockpit/SnapshotRecordAppender.kt',
  'bff/src/main/kotlin/dev/kore/bff/cockpit/SnapshotRoute.kt',
  'bff/src/test/kotlin/dev/kore/bff/cockpit/PlanStoreEndToEndTest.kt',
  'bff/src/test/kotlin/dev/kore/bff/cockpit/MandatesSectionTest.kt',
  'bff/src/test/kotlin/dev/kore/bff/cockpit/SandboxRowsTest.kt',
  'bff/src/test/kotlin/dev/kore/bff/cockpit/SnapshotSandboxesTest.kt',
  'frontend/src/SandboxRows.test.tsx',
  'frontend/src/sandbox-rows.test.ts',
  'frontend/src/snapshot-check-sandboxes.test.ts',
]);

const storedChangeRecordFiles = new Set([
  'bff/src/main/kotlin/dev/kore/bff/cockpit/ChangeRecord.kt',
  'bff/src/main/kotlin/dev/kore/bff/cockpit/Detect.kt',
  'bff/src/main/kotlin/dev/kore/bff/cockpit/LatestLookup.kt',
  'bff/src/test/kotlin/dev/kore/bff/cockpit/DetectTest.kt',
]);

const laneSubjectProducerFiles = new Set([
  'bff/src/main/kotlin/dev/kore/bff/registration/RegistrationRecord.kt',
  'bff/src/test/kotlin/dev/kore/bff/registration/RegistrationCheckTest.kt',
  'bff/src/test/kotlin/dev/kore/bff/registration/RegistrationRecordAppenderTest.kt',
  'bff/src/test/kotlin/dev/kore/bff/registration/RegistrationRecordKeysTest.kt',
  'bff/src/test/kotlin/dev/kore/bff/registration/RegistrationRouteTest.kt',
  'bff/src/test/kotlin/dev/kore/bff/cockpit/SandboxReportCheckTest.kt',
  'bff/src/test/kotlin/dev/kore/bff/registration/RegistrationSandboxRouteTest.kt',
]);

const buildsStoredChangeRecord = /ChangeRecord|LatestLookup|Detect/;

const buildsSnapshotHeader = /\b(schemaVersion|generatedAt)\b/;

function walk(directory, found) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (skippedDirectories.has(entry.name)) continue;
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      walk(path, found);
    } else if (sourceFile.test(entry.name)) {
      found.push(relative(repoRoot, path).split(sep).join('/'));
    }
  }
}

function sourceFiles() {
  const found = [];
  for (const root of scannedRoots) walk(join(repoRoot, root), found);
  return found.sort();
}

function read(file) {
  return readFileSync(join(repoRoot, file), 'utf8');
}

test('no file under bff/ or frontend/ posts a snapshot to the ingest route yet', () => {
  const posters = sourceFiles().filter((file) => read(file).includes('/ingest'));
  assert.deepEqual(
    posters,
    [],
    `these files post a snapshot to the ingest route, so the schema test must cover them first: ${posters.join(', ')}`,
  );
});

test('no file under bff/ or frontend/ builds a snapshot body, except a reader fixture on the allowlist', () => {
  const builders = sourceFiles().filter(
    (file) =>
      !readerFixtures.has(file) &&
      !storedChangeRecordFiles.has(file) &&
      !laneSubjectProducerFiles.has(file) &&
      buildsSnapshotBody.test(read(file)),
  );
  assert.deepEqual(
    builders,
    [],
    `these files build a snapshot body, so the schema test must cover them first: ${builders.join(', ')}`,
  );
});

test('the reader fixture allowlist names only files that exist and still build a snapshot body', () => {
  for (const file of readerFixtures) {
    assert.ok(existsSync(join(repoRoot, file)), `${file} does not exist; remove it from the allowlist`);
    assert.match(read(file), buildsSnapshotBody, `${file} no longer builds a snapshot body; remove it from the allowlist`);
  }
});

test('the lane subject producer set names only files that exist', () => {
  for (const file of laneSubjectProducerFiles) {
    assert.ok(existsSync(join(repoRoot, file)), `${file} does not exist; remove it from the lane subject producer set`);
  }
});

test('the stored change record files build a stored change record, not a snapshot body', () => {
  for (const file of storedChangeRecordFiles) {
    assert.match(read(file), buildsStoredChangeRecord, `${file} no longer builds a stored change record; remove it from the stored change record set`);
    assert.ok(!readerFixtures.has(file), `${file} is a reader fixture, so it cannot also be a stored change record`);
  }
});

test('the stored change record files build no schemaVersion or generatedAt, so they match only the record observedAt', () => {
  for (const file of storedChangeRecordFiles) {
    assert.ok(!buildsSnapshotHeader.test(read(file)), `${file} builds a snapshot header field, so it is a snapshot body and cannot stay in the stored change record set`);
  }
});

test('the stored change record set names only files that exist and still build a stored change record', () => {
  for (const file of storedChangeRecordFiles) {
    assert.ok(existsSync(join(repoRoot, file)), `${file} does not exist; remove it from the stored change record set`);
    assert.match(read(file), buildsStoredChangeRecord, `${file} no longer builds a stored change record; remove it from the stored change record set`);
  }
});
