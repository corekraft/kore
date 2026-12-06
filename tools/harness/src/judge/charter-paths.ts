export const CHARTER_PATHS: readonly RegExp[] = [
  /^docs\/(?:.*\/)?decisions\/02(?:15|22)-[^/]*\.md$/,
  /^tools\/harness\/src\/decision\/(?:reserved|hard-limits)\.ts$/,
  /^tools\/harness\/src\/judge\/charter(?:-flag|-gather)?\.ts$/,
];

export const isCharterPath = (path: string): boolean =>
  CHARTER_PATHS.some((pattern) => pattern.test(path));
