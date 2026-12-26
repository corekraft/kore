import { readFile } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import { helmInstalledComponents, platformPlan } from "../config/index.js";
import { withLockedApplicationImages } from "./golden-path-delivery-app-lock.js";
import {
  derivedValues,
  migrationHookValues,
} from "./golden-path-delivery-derived.js";
import { composeGoldenPathDelivery } from "./golden-path-delivery.js";
import { git, koreRepositoryURL } from "./kore-repository.js";
import {
  fakeComponent,
  fakeRepository,
  fakeRunner,
} from "./platform-support.js";

vi.mock("node:fs/promises");
vi.mock("../config/index.js");
vi.mock("./golden-path-delivery-app-references.js");
vi.mock("./golden-path-delivery-app-lock.js");
vi.mock("./golden-path-delivery-derived.js");
vi.mock("./golden-path-delivery-database-claims.js");
vi.mock("./golden-path-delivery-undercurrent.js");
vi.mock("./kore-repository.js");

const digest = (c: string) => `sha256:${c.repeat(64)}`;
const lock = {
  entries: {
    "static-frontend": { image: "ghcr.io/o/fe", digest: digest("1") },
    "kotlin-bff": { image: "ghcr.io/o/bff", digest: digest("2") },
  },
};

const catalogWithOperator = [
  fakeComponent({ name: "external-secrets", namespace: "external-secrets" }),
  fakeComponent({ name: "cloudnative-pg", namespace: "cnpg-system" }),
];

function withFlag(
  on: boolean,
  components: ReturnType<typeof fakeComponent>[] = catalogWithOperator,
) {
  const base = fakeRepository();
  return {
    ...base,
    catalog: { components },
    environment: {
      ...base.environment,
      features: { "golden-path-ingress-limit": on },
    },
  };
}

beforeEach(() => {
  vi.mocked(withLockedApplicationImages).mockImplementation(
    async (repo) => repo,
  );
  vi.mocked(derivedValues).mockResolvedValue({});
  vi.mocked(migrationHookValues).mockReturnValue({});
  vi.mocked(helmInstalledComponents).mockReturnValue([
    fakeComponent({ name: "kore-golden-path-delivery" }),
  ]);
  vi.mocked(platformPlan).mockReturnValue({
    domain: "kore.internal",
    organizationId: "platform",
  });
  vi.mocked(readFile).mockResolvedValue(JSON.stringify(lock));
  vi.mocked(git).mockResolvedValue("a".repeat(40));
  vi.mocked(koreRepositoryURL).mockResolvedValue(
    "https://github.com/corekraft/kore.git",
  );
});

test("with golden-path-ingress-limit on the values carry the flag, so the ApplicationSet passes it to each workload", async () => {
  const composed = await composeGoldenPathDelivery(
    withFlag(true),
    fakeRunner(() => ""),
    "template.lock.json",
  );
  expect(composed.goldenPathDelivery).toMatchObject({
    goldenPathIngressLimit: true,
  });
});

test("with golden-path-ingress-limit off the values carry no flag value, so the flag-off render is unchanged", async () => {
  const composed = await composeGoldenPathDelivery(
    withFlag(false),
    fakeRunner(() => ""),
    "template.lock.json",
  );
  expect(composed.goldenPathDelivery).not.toHaveProperty(
    "goldenPathIngressLimit",
  );
});

test("with golden-path-ingress-limit on the ingress values carry the database operator namespace and the database pod label, so the delivery passes them to each workload", async () => {
  const composed = await composeGoldenPathDelivery(
    withFlag(true),
    fakeRunner(() => ""),
    "template.lock.json",
  );
  expect(composed.goldenPathDelivery?.ingress).toMatchObject({
    databaseOperator: {
      namespace: "cnpg-system",
      podLabel: "cnpg.io/cluster",
    },
  });
});

test("with golden-path-ingress-limit on the ingress values carry the mesh probe address, so the delivery passes it to each workload", async () => {
  const composed = await composeGoldenPathDelivery(
    withFlag(true),
    fakeRunner(() => ""),
    "template.lock.json",
  );
  expect(composed.goldenPathDelivery?.ingress).toMatchObject({
    meshProbeCIDR: "169.254.7.127/32",
  });
});

test("with golden-path-ingress-limit off the ingress values carry no mesh probe address, so the flag-off render is unchanged", async () => {
  const composed = await composeGoldenPathDelivery(
    withFlag(false),
    fakeRunner(() => ""),
    "template.lock.json",
  );
  expect(composed.goldenPathDelivery?.ingress).not.toHaveProperty(
    "meshProbeCIDR",
  );
});

test("with golden-path-ingress-limit on the database operator namespace is the namespace of the cloudnative-pg catalog entry, not a fixed name", async () => {
  const composed = await composeGoldenPathDelivery(
    withFlag(true, [
      fakeComponent({
        name: "cloudnative-pg",
        namespace: "db-operator-system",
      }),
    ]),
    fakeRunner(() => ""),
    "template.lock.json",
  );
  expect(composed.goldenPathDelivery?.ingress.databaseOperator).toEqual({
    namespace: "db-operator-system",
    podLabel: "cnpg.io/cluster",
  });
});

test("with golden-path-ingress-limit on and no cloudnative-pg catalog entry, the composition is refused, naming the catalog entry to add", async () => {
  await expect(
    composeGoldenPathDelivery(
      withFlag(true, [
        fakeComponent({ name: "external-secrets", namespace: "es" }),
      ]),
      fakeRunner(() => ""),
      "template.lock.json",
    ),
  ).rejects.toThrow(
    "the component catalog has no cloudnative-pg entry, so golden-path-ingress-limit cannot name the database operator namespace; add cloudnative-pg to infra/catalog/components.yaml, or turn golden-path-ingress-limit off",
  );
});

test("with golden-path-ingress-limit off the ingress values carry no database operator, so the flag-off render is unchanged", async () => {
  const composed = await composeGoldenPathDelivery(
    withFlag(false),
    fakeRunner(() => ""),
    "template.lock.json",
  );
  expect(composed.goldenPathDelivery?.ingress).not.toHaveProperty(
    "databaseOperator",
  );
});
