import { expect, test } from "vitest";
import type { GoldenPathDeliveryValues } from "../config/index.js";
import { fakeComponent, fakeRepository } from "./platform-support.js";
import { goldenPathArgs } from "./golden-path-args.js";

const digest = `sha256:${"1".repeat(64)}`;

const base: GoldenPathDeliveryValues = {
  repoURL: "https://github.com/corekraft/kore.git",
  revision: "a".repeat(40),
  environment: "nonprod",
  templateImages: {},
  ingress: { platformDomain: "kore.internal", gatewayClassName: "istio" },
};

const settings: Record<
  keyof GoldenPathDeliveryValues,
  Partial<GoldenPathDeliveryValues>
> = {
  repoURL: { repoURL: "https://github.com/corekraft/other.git" },
  revision: { revision: "b".repeat(40) },
  environment: { environment: "prod" },
  templateImages: {
    templateImages: { "static-frontend": { image: "ghcr.io/o/fe", digest } },
  },
  appImages: { appImages: { auth: { frontend: "fe", bff: "bff" } } },
  componentDeclarations: { componentDeclarations: true },
  claimedNames: { claimedNames: { auth: ["auth"] } },
  ingress: {
    ingress: { platformDomain: "other.internal", gatewayClassName: "istio" },
  },
  serviceListenerSets: {
    serviceListenerSets: true,
    ingress: {
      platformDomain: "kore.internal",
      gatewayClassName: "istio",
      internalDomain: "internal.kore",
      internalGateway: { name: "internal", namespace: "gateways" },
    },
  },
  goldenPathExternalFrontend: { goldenPathExternalFrontend: true },
  goldenPathIngressLimit: { goldenPathIngressLimit: true },
  goldenPathSessionClaimPruneGuard: { goldenPathSessionClaimPruneGuard: true },
  sharedGateway: { sharedGateway: true },
  templateAdmission: { templateAdmission: true },
  safetyDefaults: { safetyDefaults: true },
  imageDigestEnv: { imageDigestEnv: true },
  serviceIdentity: { serviceIdentity: true },
  bffSharedSession: { bffSharedSession: true },
  bffNoTokens: { bffNoTokens: true },
  followMain: { followMain: true },
  followProof: { followProof: "proof-1" },
  serviceDatabases: { serviceDatabases: true },
  migrationHook: { migrationHook: true },
  dynamicDdlCredential: { dynamicDdlCredential: true },
  undercurrentDelivery: { undercurrentDelivery: true },
  flagServiceDelivery: { flagServiceDelivery: true },
  heldServices: { heldServices: ["lanes"] },
  appDelivery: { appDelivery: true },
  appImageGhcrPull: { appImageGhcrPull: true },
  registryAddress: { registryAddress: "registry.kore.internal:5000" },
  autoscaling: { autoscaling: true },
  serviceRecords: { serviceRecords: true },
  environmentRecordsPath: {
    environmentRecordsPath: "infra/environments/nonprod/records",
  },
  suborgTenancy: { suborgTenancy: true },
  signin: { signin: { issuerUri: "https://issuer.kore.internal" } },
  preview: {
    preview: {
      suborg: "acme",
      service: "auth",
      flag: "preview-auth",
      components: { bff: { digest, attestation: "attestation" } },
    },
  },
};

const argsFor = (values: Partial<GoldenPathDeliveryValues>) =>
  goldenPathArgs(
    {
      ...fakeRepository({
        features: {
          "app-image-ghcr-pull": true,
          "golden-path-session-claim-prune-guard": true,
        },
      }),
      goldenPathDelivery: { ...base, ...values },
    },
    fakeComponent({ name: "kore-golden-path-delivery" }),
  );

const isValueKey = (key: string): key is keyof GoldenPathDeliveryValues =>
  key in settings;

const keys = Object.keys(settings).filter(isValueKey);

const withoutArgument: ReadonlySet<keyof GoldenPathDeliveryValues> = new Set([
  "preview",
]);

test.each(keys.filter((key) => !withoutArgument.has(key)))(
  "setting %s in the golden-path values changes the helm arguments, so the chart receives it",
  (key) => {
    expect(argsFor(settings[key])).not.toEqual(argsFor({}));
  },
);

test.each([...withoutArgument])(
  "%s is a known value with no helm argument; when it gains one, remove it from the list",
  (key) => {
    expect(argsFor(settings[key])).toEqual(argsFor({}));
  },
);
