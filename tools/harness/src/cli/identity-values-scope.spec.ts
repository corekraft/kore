import { describe, expect, it } from "vitest";
import {
  CATALOG_PATH,
  valuesMoveScope,
  type Catalog,
  type CatalogComponent,
} from "./identity-values-scope.js";

const observability: CatalogComponent = {
  name: "kore-observability-config",
  kind: "local-chart",
  chart: "infra/observability/config",
  timeout: "2m",
};

const storage: CatalogComponent = {
  name: "kore-storage",
  kind: "local-chart",
  chart: "infra/storage",
  timeout: "1m",
};

const catalog = (...components: CatalogComponent[]): Catalog => ({
  components,
});

const movedLayer = "infra/observability/config/values-alerts.yaml";

const moved: Catalog = catalog({ ...observability, values: [movedLayer] });

describe("valuesMoveScope names the one chart whose values a change moves", () => {
  it("finds the component and its layers when its catalog values key gains a file inside the chart", () => {
    const scope = valuesMoveScope(
      [CATALOG_PATH, "infra/observability/config/values.yaml", movedLayer],
      catalog(observability),
      moved,
    );
    expect(scope).toEqual({
      component: "kore-observability-config",
      root: "infra/observability/config/",
      catalogMoved: true,
      layers: [movedLayer],
    });
  });

  it("finds the component from its chart's values.yaml when the catalog is unchanged", () => {
    const scope = valuesMoveScope(
      ["infra/observability/config/values.yaml"],
      catalog(observability),
      catalog(observability),
    );
    expect(scope?.component).toBe("kore-observability-config");
    expect(scope?.catalogMoved).toBe(false);
  });

  it("ignores a changed file that no local chart owns", () => {
    expect(
      valuesMoveScope(
        ["tools/kore/integration/config/vps-disk-alert-rules.spec.ts"],
        catalog(observability),
        catalog(observability),
      ),
    ).toBeUndefined();
  });
});

describe("valuesMoveScope refuses a catalog change that is not only a values key", () => {
  it("is out of scope when the catalog changes another key of the component as well", () => {
    const changed = catalog({
      ...observability,
      values: [movedLayer],
      timeout: "9m",
    });
    expect(
      valuesMoveScope([CATALOG_PATH], catalog(observability), changed),
    ).toBeUndefined();
  });

  it("is out of scope when the catalog changes a key of another component", () => {
    expect(
      valuesMoveScope(
        [CATALOG_PATH],
        catalog(observability, storage),
        catalog(
          { ...observability, values: [movedLayer] },
          { ...storage, timeout: "5m" },
        ),
      ),
    ).toBeUndefined();
  });

  it("is out of scope when the values keys of two components move together", () => {
    const both = catalog(
      { ...observability, values: [movedLayer] },
      { ...storage, values: ["infra/storage/b.yaml"] },
    );
    expect(
      valuesMoveScope([CATALOG_PATH], catalog(observability, storage), both),
    ).toBeUndefined();
  });

  it("is out of scope when a catalog values file lies outside the chart it renders", () => {
    const outside = catalog({
      ...observability,
      values: ["infra/environments/common/values/observability.yaml"],
    });
    expect(
      valuesMoveScope([CATALOG_PATH], catalog(observability), outside),
    ).toBeUndefined();
  });
});

describe("valuesMoveScope renders only the chart on its allow list", () => {
  it.each([
    "kore-service-observability",
    "oci-registry",
    "kore-platform-apis",
    "kore-platform-keycloak",
    "kore-image-policy",
    "kore-postgresql-rbac",
  ])(
    "is out of scope for %s, which kore installs with --set arguments the check does not render",
    (name) => {
      const other: CatalogComponent = {
        name,
        kind: "local-chart",
        chart: `infra/charts/${name}`,
        timeout: "2m",
      };
      const layer = `infra/charts/${name}/values-alerts.yaml`;
      expect(
        valuesMoveScope(
          [CATALOG_PATH],
          catalog(other),
          catalog({ ...other, values: [layer] }),
        ),
      ).toBeUndefined();
    },
  );
});

describe("valuesMoveScope refuses a change it cannot render as one chart", () => {
  it("is out of scope for a component that is not a local chart", () => {
    const helm: CatalogComponent = {
      name: "prometheus",
      kind: "helm",
      chart: "prometheus",
    };
    expect(
      valuesMoveScope(["prometheus/values.yaml"], catalog(helm), catalog(helm)),
    ).toBeUndefined();
  });

  it("is out of scope when two charts' values files change in one diff", () => {
    const both = catalog(observability, storage);
    expect(
      valuesMoveScope(
        ["infra/observability/config/values.yaml", "infra/storage/values.yaml"],
        both,
        both,
      ),
    ).toBeUndefined();
  });
});
