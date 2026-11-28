import { expect, test, vi } from "vitest";
import {
  alertEmailHelmArgs,
  alertForwardingHelmArgs,
  applicationImageArgs,
  dashboardSidecarHelmArgs,
  keycloakOperatorProbeHelmArgs,
  platformHelmArgs,
  prometheusPortalHelmArgs,
  registeredServiceHelmArgs,
  suborgDeliveryArgs,
  type Component,
  type Repository,
} from "../config/index.js";
import { backupFactsHelmArgs } from "./backup-facts-values.js";
import { goldenPathArgs } from "./golden-path-args.js";
import { trailingArgs } from "./helm-trailing-args.js";

// The arguments a component takes last. Each collaborator is mocked, so the test pins
// the order the arguments are appended in and what each collaborator is given.

vi.mock("../config/index.js", () => ({
  alertEmailHelmArgs: vi.fn(),
  alertForwardingHelmArgs: vi.fn(),
  applicationImageArgs: vi.fn(),
  dashboardSidecarHelmArgs: vi.fn(),
  keycloakOperatorProbeHelmArgs: vi.fn(),
  platformHelmArgs: vi.fn(),
  prometheusPortalHelmArgs: vi.fn(),
  registeredServiceHelmArgs: vi.fn(),
  suborgDeliveryArgs: vi.fn(),
}));
vi.mock("./backup-facts-values.js", () => ({ backupFactsHelmArgs: vi.fn() }));
vi.mock("./golden-path-args.js", () => ({ goldenPathArgs: vi.fn() }));

const component = { name: "kore-platform-apis" } as Component;
const repository = {
  environment: "vps",
  suborgs: ["acme"],
  registeredServices: [{ name: "checkout" }],
} as unknown as Repository;

/** Every collaborator returns a marker of its own, so the order shows in the result. */
function markers(): void {
  vi.mocked(goldenPathArgs).mockReturnValue(["golden"]);
  vi.mocked(platformHelmArgs).mockReturnValue(["platform"]);
  vi.mocked(suborgDeliveryArgs).mockReturnValue(["suborg"]);
  vi.mocked(applicationImageArgs).mockReturnValue(["images"]);
  vi.mocked(alertEmailHelmArgs).mockReturnValue(["alert-email"]);
  vi.mocked(alertForwardingHelmArgs).mockReturnValue(["alert-forwarding"]);
  vi.mocked(registeredServiceHelmArgs).mockReturnValue(["registered"]);
  vi.mocked(backupFactsHelmArgs).mockReturnValue(["backup"]);
  vi.mocked(dashboardSidecarHelmArgs).mockReturnValue(["dashboard"]);
  vi.mocked(prometheusPortalHelmArgs).mockReturnValue(["prometheus"]);
  vi.mocked(keycloakOperatorProbeHelmArgs).mockReturnValue(["keycloak"]);
}

test("a component's trailing arguments are appended in order: golden-path, platform, suborg, image policy, alert, registered Service, backup, dashboard, Prometheus, then keycloak", () => {
  markers();
  expect(trailingArgs(repository, component)).toStrictEqual([
    "golden",
    "platform",
    "suborg",
    "images",
    "alert-email",
    "alert-forwarding",
    "registered",
    "backup",
    "dashboard",
    "prometheus",
    "keycloak",
  ]);
});

test("the platform arguments get the process environment and the suborgs, and the registered Services default to none", () => {
  markers();
  trailingArgs({ environment: "vps" } as unknown as Repository, component);
  expect(vi.mocked(platformHelmArgs).mock.calls).toStrictEqual([
    ["vps", "kore-platform-apis", process.env, []],
  ]);
  expect(vi.mocked(registeredServiceHelmArgs).mock.calls).toStrictEqual([
    ["vps", "kore-platform-apis", []],
  ]);
});

test("the image policy and suborg delivery arguments are given the repository and the component name", () => {
  markers();
  trailingArgs(repository, component);
  expect(vi.mocked(applicationImageArgs).mock.calls).toStrictEqual([
    [repository, "kore-platform-apis"],
  ]);
  expect(vi.mocked(suborgDeliveryArgs).mock.calls).toStrictEqual([
    [repository, "kore-platform-apis"],
  ]);
});
