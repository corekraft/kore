import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { LOCAL_OVERLAY } from "./type-aware-lint-flag.mjs";

export { LOCAL_OVERLAY };

export const RELATED_TESTS_IN_CI_FLAG = "related-tests-in-ci";

export function relatedTestsInCiOn(overlayText) {
  let overlay;
  try {
    overlay = JSON.parse(overlayText);
  } catch (error) {
    throw new Error(
      `The local overlay ${LOCAL_OVERLAY} is not JSON, so the ${RELATED_TESTS_IN_CI_FLAG} flag cannot be read: ${error.message}. Fix its syntax and rerun the commit or the check.`,
    );
  }
  return overlay.features?.[RELATED_TESTS_IN_CI_FLAG] === true;
}

export function readRelatedTestsInCi(root) {
  return relatedTestsInCiOn(readFileSync(join(root, LOCAL_OVERLAY), "utf8"));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
  process.stdout.write(`${readRelatedTestsInCi(root)}\n`);
}
