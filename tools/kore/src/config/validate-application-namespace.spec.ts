import { beforeEach, expect, test, vi } from "vitest";
import { k3dErrors } from "./k3d-errors.js";
import { imageListErrors } from "./approved.js";
import { overlayErrors, overlayWarnings } from "./overlay-errors.js";
import { orderedComponents, readinessErrors } from "./order.js";
import { policyErrors } from "./policy-validation.js";
import { environmentFieldErrors } from "./environment-errors.js";
import { validateRepository } from "./validate.js";
import type { Component, Repository } from "./types.js";
import {
  fakeCatalog,
  fakeComponent,
  fakeEnvironment,
  fakeRepository,
  fakeVersions,
} from "./config-support.js";

vi.mock("./approved.js", () => ({ imageListErrors: vi.fn() }));
vi.mock("./k3d-errors.js", () => ({ k3dErrors: vi.fn() }));
vi.mock("./order.js", () => ({
  orderedComponents: vi.fn(),
  readinessErrors: vi.fn(),
}));
vi.mock("./overlay-errors.js", () => ({
  overlayErrors: vi.fn(),
  overlayWarnings: vi.fn(),
}));
vi.mock("./policy-validation.js", () => ({ policyErrors: vi.fn() }));
vi.mock("./environment-errors.js", () => ({
  environmentFieldErrors: vi.fn(),
}));

function component(fields: Partial<Component>): Component {
  return fakeComponent({ ownsCRDs: [], ...fields });
}

function repositoryWith(components: Component[]): Repository {
  return fakeRepository({
    versions: fakeVersions({ istio: "1.23.0" }, {}),
    catalog: fakeCatalog(components),
    environment: fakeEnvironment(),
  });
}

async function messageOf(repository: Repository): Promise<string | undefined> {
  try {
    await validateRepository(repository);
    return undefined;
  } catch (error) {
    return (error as Error).message;
  }
}

beforeEach(() => {
  vi.mocked(k3dErrors).mockReturnValue([]);
  vi.mocked(overlayErrors).mockResolvedValue([]);
  vi.mocked(overlayWarnings).mockReturnValue([]);
  vi.mocked(imageListErrors).mockResolvedValue([]);
  vi.mocked(policyErrors).mockResolvedValue([]);
  vi.mocked(readinessErrors).mockReturnValue([]);
  vi.mocked(environmentFieldErrors).mockReturnValue([]);
  vi.mocked(orderedComponents).mockReturnValue([]);
});

test("applicationNamespace that is not a boolean is refused, with the fix in the message", async () => {
  const repository = repositoryWith([
    component({
      name: "kore-grants-certificate",
      namespace: "grants",
      applicationNamespace: "yes" as unknown as boolean,
    }),
  ]);
  expect(await messageOf(repository)).toBe(
    "kore-grants-certificate: applicationNamespace must be a boolean. Set it to true or false in infra/catalog/components.yaml.",
  );
});

test("applicationNamespace true on a fixed system namespace is refused, naming the namespace and the fix", async () => {
  const repository = repositoryWith([
    component({
      name: "kore-grants-certificate",
      namespace: "kube-system",
      applicationNamespace: true,
    }),
  ]);
  expect(await messageOf(repository)).toBe(
    "kore-grants-certificate: applicationNamespace is refused in fixed system namespace kube-system, which is always a platform namespace. Remove applicationNamespace from kore-grants-certificate, or give it its own application namespace.",
  );
});

test("applicationNamespace true in a namespace that also holds a platform component is refused, naming that component and the fix", async () => {
  const repository = repositoryWith([
    component({
      name: "kore-grants-certificate",
      namespace: "grants",
      applicationNamespace: true,
    }),
    component({ name: "kore-registry", namespace: "grants" }),
  ]);
  expect(await messageOf(repository)).toBe(
    "kore-grants-certificate: applicationNamespace is refused because namespace grants also holds kore-registry, which does not set applicationNamespace. Give kore-grants-certificate its own namespace, or remove applicationNamespace from kore-grants-certificate.",
  );
});

test("applicationNamespace true passes alone in its namespace, and false changes nothing even on a system namespace", async () => {
  const alone = repositoryWith([
    component({
      name: "kore-grants-certificate",
      namespace: "grants",
      applicationNamespace: true,
    }),
  ]);
  const falseOnSystem = repositoryWith([
    component({
      name: "kore-registry",
      namespace: "kube-system",
      applicationNamespace: false,
    }),
  ]);
  expect(await messageOf(alone)).toBeUndefined();
  expect(await messageOf(falseOnSystem)).toBeUndefined();
});
