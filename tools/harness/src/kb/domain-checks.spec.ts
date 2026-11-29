// The domain-checks entry point runs no checks yet, so kb-check reports exactly what it reported before the domain documents existed.
// Docs: docs/domains/context-map.md

import { expect, test } from "vitest";
import { findings } from "./index.js";
import {
  CAPABILITIES,
  CHARTER,
  ONE_CAPABILITY,
  capabilities,
  charter,
  tree,
} from "./domain-fixtures.js";

const BASE = {
  "docs/index.md": "",
  "docs/domains/context-map.md": "# Context map\n",
};

test("a malformed charter and capability list add no kb-check finding yet", () => {
  const withBroken = findings(
    tree({
      ...BASE,
      [CHARTER]: charter("owns: nope"),
      [CAPABILITIES]: capabilities(
        ONE_CAPABILITY.replace("status: built", "status: shipped"),
      ),
    }),
  );
  expect(withBroken).toEqual(findings(tree(BASE)));
});

test("a valid charter and capability list add no kb-check finding either", () => {
  const withValid = findings(
    tree({
      ...BASE,
      [CHARTER]: charter(`owns: ["tools/harness/src/kb/**"]`),
      [CAPABILITIES]: capabilities(ONE_CAPABILITY),
    }),
  );
  expect(withValid).toEqual(findings(tree(BASE)));
});
