const LISTED_TEST_FILES: ReadonlyMap<string, string> = new Map([
  ["ed24068d32f8fdd21a6c533050715c2e12b30b33", "schema/check.test.mjs"],
  ["1481b27754e9de7a252040be6bf73ee9e263689f", "schema/check.test.mjs"],
  [
    "266a44834316d52bd08e2d4ede25c2f6351d9042",
    "bff/src/test/kotlin/dev/kore/bff/cockpit/LaneRecordCheckTest.kt",
  ],
]);

export function listedIdentityCover(
  sha: string,
  addedOrChangedPaths: string[],
): boolean {
  const testPath = LISTED_TEST_FILES.get(sha);
  return testPath !== undefined && addedOrChangedPaths.includes(testPath);
}
