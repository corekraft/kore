import type { ChangedFile } from "./diff.js";

export const NOT_BEHAVIOUR =
  /(\.md$|\.spec\.[cm]?[jt]sx?$|\.test\.[cm]?[jt]sx?$|^docs\/)/;

export const allQuiet = (f: ChangedFile) =>
  [f.path, f.previousPath].every((p) => NOT_BEHAVIOUR.test(p));

const TEST_SUPPORT =
  /(\.fixtures\.[cm]?[jt]sx?$|-fixtures\.[cm]?[jt]sx?$|-support\.[cm]?[jt]sx?$|\.live\.[cm]?[jt]sx?$)/;

const TESTING_DIR = /(^|\/)testing\//;

export const testSupport = (f: ChangedFile) =>
  [f.path, f.previousPath].every(
    (p) => TEST_SUPPORT.test(p) || TESTING_DIR.test(p),
  );

export const nonTestSources = (files: readonly ChangedFile[]) =>
  files.filter((f) => !allQuiet(f) && !testSupport(f));

export const testPath = (path: string): boolean =>
  NOT_BEHAVIOUR.test(path) || TEST_SUPPORT.test(path) || TESTING_DIR.test(path);
