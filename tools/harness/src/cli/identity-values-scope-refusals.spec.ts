import { describe, expect, it } from "vitest";
import {
  CATALOG_PATH,
  valuesMoveScope,
  type Catalog,
  type CatalogComponent,
} from "./identity-values-scope.js";

const layer = "infra/observability/config/values-alerts.yaml";
const component: CatalogComponent = {
  name: "kore-observability-config",
  kind: "local-chart",
  chart: "infra/observability/config",
};

describe("valuesMoveScope refuses a catalog change outside the values key", () => {
  it("is out of scope when a top-level catalog key changes along with the values list", () => {
    const base: Catalog & { $schema: string } = {
      $schema: "one",
      components: [component],
    } as Catalog & { $schema: string };
    const head = {
      $schema: "two",
      components: [{ ...component, values: [layer] }],
    } as Catalog;
    expect(valuesMoveScope([CATALOG_PATH], base, head)).toBeUndefined();
  });

  it("is out of scope for a chart that is not on the allow list, such as kore-config-delivery", () => {
    const delivery: CatalogComponent = {
      name: "kore-config-delivery",
      kind: "local-chart",
      chart: "infra/config-delivery",
    };
    const head = {
      components: [{ ...delivery, values: ["infra/config-delivery/x.yaml"] }],
    };
    expect(
      valuesMoveScope([CATALOG_PATH], { components: [delivery] }, head),
    ).toBeUndefined();
  });

  it("is out of scope for a component that has catalog patches", () => {
    const patched = { ...component, patches: ["infra/patches/a.yaml"] };
    const head = {
      components: [{ ...patched, values: [layer] }],
    };
    expect(
      valuesMoveScope([CATALOG_PATH], { components: [patched] }, head),
    ).toBeUndefined();
  });
});

describe("valuesMoveScope refuses a chart that a second release also reads", () => {
  const tenant: CatalogComponent = {
    name: "kore-observability-tenant",
    kind: "local-chart",
    chart: "infra/observability/config",
  };

  it("is out of scope when another component at the base and the head uses the same chart directory", () => {
    const base = { components: [component, tenant] };
    const head = {
      components: [{ ...component, values: [layer] }, tenant],
    };
    expect(valuesMoveScope([CATALOG_PATH], base, head)).toBeUndefined();
  });

  it("is out of scope when another component at the head uses the same chart directory under another kind", () => {
    const helmTenant: CatalogComponent = {
      name: "kore-observability-mirror",
      kind: "helm",
      chart: "infra/observability/config",
    };
    const base = { components: [component, helmTenant] };
    const head = {
      components: [{ ...component, values: [layer] }, helmTenant],
    };
    expect(valuesMoveScope([CATALOG_PATH], base, head)).toBeUndefined();
  });
});

describe("valuesMoveScope refuses a component that Argo CD owns", () => {
  it("is out of scope when the base component already has the argocd owner", () => {
    const owned = { ...component, owner: "argocd" };
    const head = {
      components: [{ ...owned, values: [layer] }],
    };
    expect(
      valuesMoveScope([CATALOG_PATH], { components: [owned] }, head),
    ).toBeUndefined();
  });
});
