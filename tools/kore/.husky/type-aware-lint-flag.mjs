import { readFileSync } from "node:fs";
import { join } from "node:path";

export const TYPE_AWARE_LINT_IN_CI_FLAG = "type-aware-lint-in-ci";
export const LOCAL_OVERLAY = "infra/environments/local/environment.yaml";

export function typeAwareLintInCiOn(overlayText) {
  let overlay;
  try {
    overlay = JSON.parse(overlayText);
  } catch (error) {
    throw new Error(
      `The local overlay ${LOCAL_OVERLAY} is not JSON, so the ${TYPE_AWARE_LINT_IN_CI_FLAG} flag cannot be read: ${error.message}. Fix its syntax and rerun the commit or the check.`,
    );
  }
  return overlay.features?.[TYPE_AWARE_LINT_IN_CI_FLAG] === true;
}

export function readTypeAwareLintInCi(root) {
  return typeAwareLintInCiOn(readFileSync(join(root, LOCAL_OVERLAY), "utf8"));
}
