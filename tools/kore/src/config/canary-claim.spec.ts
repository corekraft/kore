import { expect, test } from "vitest";
import { canaryClaim } from "./canary-claim.js";

test("the canary claim names the canary database, its backup-canary namespace and the kore-platform-canary component that renders it", () => {
  expect(canaryClaim).toStrictEqual({
    name: "canary-db",
    namespace: "backup-canary",
    component: "kore-platform-canary",
  });
});
