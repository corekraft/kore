import type { ChangedFile } from "./diff.js";

export const NOT_BEHAVIOUR =
  /(\.md$|\.spec\.[cm]?[jt]sx?$|\.test\.[cm]?[jt]sx?$|^docs\/)/;

const APP_ROOT = /^apps\/[^/]+\//;
const SRC_MAIN = /(^|\/)src\/main/;
const SRC_TEST = /(^|\/)src\/test\//;
const SRC_TEST_RESOURCES = /(^|\/)src\/test\/resources\//;

const isKotlinTest = (path: string): boolean => {
  const test = path.search(SRC_TEST);
  const main = path.search(SRC_MAIN);
  return (
    APP_ROOT.test(path) &&
    path.endsWith(".kt") &&
    test !== -1 &&
    (main === -1 || main > test) &&
    !SRC_TEST_RESOURCES.test(path)
  );
};

export const allQuiet = (f: ChangedFile) =>
  [f.path, f.previousPath].every(
    (p) => NOT_BEHAVIOUR.test(p) || isKotlinTest(p),
  );

const TEST_SUPPORT =
  /(\.fixtures\.[cm]?[jt]sx?$|-fixtures\.[cm]?[jt]sx?$|-support\.[cm]?[jt]sx?$|\.live\.[cm]?[jt]sx?$)/;

const TESTING_DIR = /(^|\/)testing\//;

export const testSupport = (f: ChangedFile) =>
  [f.path, f.previousPath].every(
    (p) => TEST_SUPPORT.test(p) || TESTING_DIR.test(p),
  );

export const nonTestSources = (files: readonly ChangedFile[]) =>
  files.filter((f) => !allQuiet(f) && !testSupport(f));
