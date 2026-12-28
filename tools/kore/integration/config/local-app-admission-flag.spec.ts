import assert from "node:assert/strict";
import { test } from "vitest";
import {
  flagEntry,
  loadRepository,
  validateRepository,
} from "../../src/config/index.js";
import { rejectionOf, withFeatures } from "./flag-manifest-support.js";

const flag = "local-app-admission";

test("local-app-admission is a feature flag that applies to local only, and is off in the local overlay", async () => {
  const { environment, flags } = await loadRepository("local");
  assert.deepEqual(flagEntry(flags, flag), {
    name: flag,
    kind: "feature",
    applies: ["local"],
  });
  assert.equal(environment.features?.[flag], false);
});

test("with local-app-admission on in kore-local and an app subject listed, the real overlay validates", async () => {
  const { environment } = await loadRepository("local");
  await validateRepository(
    await withFeatures("local", { ...environment.features, [flag]: true }),
  );
});

test("kore-nonprod, kore-prod, vps and managed-example refuse local-app-admission when it is on, and the manifest names the cause", async () => {
  for (const name of ["nonprod", "prod", "vps", "managed-example"]) {
    const { environment } = await loadRepository(name);
    const message = await rejectionOf(
      await withFeatures(name, { ...environment.features, [flag]: true }),
    );
    assert.ok(
      message.includes(
        `flag ${flag} is in the ${name} overlay but its entry applies to local only`,
      ),
      `${name}: ${message}`,
    );
  }
});

test("kore-local with local-app-admission, agent-runtime-service, agent-substrate and agent-runtime-images on is refused only for the two flags the manifest marks not applicable to local", async () => {
  const { environment } = await loadRepository("local");
  const message = await rejectionOf(
    await withFeatures("local", {
      ...environment.features,
      [flag]: true,
      "agent-runtime-service": true,
      "agent-substrate": true,
      "agent-runtime-images": true,
    }),
  );
  const refused = message
    .trim()
    .split("\n")
    .map((line) => line.split(" ")[1]);
  assert.deepEqual(refused, ["agent-runtime-service", "agent-substrate"]);
});
