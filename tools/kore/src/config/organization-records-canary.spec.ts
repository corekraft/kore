import { beforeEach, expect, test, vi } from "vitest";
import { organizationRecordErrors } from "./organization-records.js";
import { platformClaimErrors } from "./platform-claims.js";
import { reservedNameErrors } from "./suborg-names.js";

vi.mock("./platform-claims.js");
vi.mock("./suborg-names.js");

const file = "infra/environments/local/organizations/canary.json";
const reserved: ReadonlySet<string> = new Set(["argocd", "keycloak"]);

const canary = {
  apiVersion: "platform.kore.dev/v1alpha1",
  kind: "Organization",
  metadata: { name: "canary" },
  spec: {
    tenant: "platform",
    parent: "platform",
    quota: {
      requests: { cpu: "2", memory: "4Gi" },
      pods: 10,
      storage: "20Gi",
    },
  },
};

const canaryWithoutQuota = {
  ...canary,
  spec: { tenant: "platform", parent: "platform" },
};

function check(manifest: unknown): string[] {
  return organizationRecordErrors({
    file,
    stem: "canary",
    manifest,
    suborgs: new Set(),
    reserved,
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(platformClaimErrors).mockReturnValue([]);
  vi.mocked(reservedNameErrors).mockReturnValue([]);
});

test("the canary suborg record passes the claim rules and the reserved-name rule, so it has no errors", () => {
  expect(check(canary)).toEqual([]);
  expect(platformClaimErrors).toHaveBeenCalledWith([canary]);
  expect(reservedNameErrors).toHaveBeenCalledWith("canary", file, reserved);
});

test("the canary record without spec.quota fails. The error names spec.quota under the record's file path.", () => {
  vi.mocked(platformClaimErrors).mockReturnValue([
    "claims[0].spec.quota: is required for a suborg, and has no default: set requests.cpu, requests.memory, pods and storage",
  ]);
  expect(check(canaryWithoutQuota)).toEqual([
    `${file}.spec.quota: is required for a suborg, and has no default: set requests.cpu, requests.memory, pods and storage`,
  ]);
});
