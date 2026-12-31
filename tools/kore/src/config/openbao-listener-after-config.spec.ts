import { expect, test } from "vitest";
import {
  fakeCatalog,
  fakeComponent,
  fakeEnvironment,
} from "./config-support.js";
import {
  openbaoListenerAfterConfigFlag,
  withOpenbaoListenerAfterConfig,
} from "./openbao-listener-after-config.js";

const openbao = fakeComponent({
  name: "openbao",
  dependencies: ["kore-secrets-store"],
});
const other = fakeComponent({ name: "kore-registry" });

test("with the listener flag off the catalog keeps every component as it is", () => {
  const catalog = fakeCatalog([openbao, other]);
  const environment = fakeEnvironment({ features: {} });

  expect(
    withOpenbaoListenerAfterConfig(catalog, environment),
  ).toBe(catalog);
});

test("with the listener flag on openbao depends on the listener certificate", () => {
  const catalog = fakeCatalog([openbao, other]);
  const environment = fakeEnvironment({
    features: { [openbaoListenerAfterConfigFlag]: true },
  });

  expect(withOpenbaoListenerAfterConfig(catalog, environment)).toEqual({
    ...catalog,
    components: [
      {
        ...openbao,
        dependencies: [
          "kore-secrets-store",
          "kore-openbao-listener-certificate",
        ],
      },
      other,
    ],
  });
});
