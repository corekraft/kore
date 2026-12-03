declare const __HARNESS_COMMIT__: string | undefined;

export function bundleCommit(): string | undefined {
  return typeof __HARNESS_COMMIT__ === "string" && __HARNESS_COMMIT__ !== ""
    ? __HARNESS_COMMIT__
    : undefined;
}
