import { expect, test } from "vitest";
import { fakeComponent, fakeRepository } from "./platform-support.js";
import { goldenPathArgs } from "./golden-path-args.js";

const golden = {
  repoURL: "https://github.com/corekraft/kore.git",
  revision: "a".repeat(40),
  environment: "local",
  templateImages: {
    "static-frontend": {
      image: "ghcr.io/o/fe",
      digest: `sha256:${"1".repeat(64)}`,
    },
    "kotlin-bff": {
      image: "ghcr.io/o/bff",
      digest: `sha256:${"2".repeat(64)}`,
    },
  },
  ingress: { platformDomain: "kore.internal", gatewayClassName: "istio" },
};

const goldenComponent = fakeComponent({ name: "kore-golden-path-delivery" });

const listenedWithExternal = (externalGateway: {
  name: string;
  namespace: string;
  issuer?: string;
}) =>
  goldenPathArgs(
    {
      ...fakeRepository(),
      goldenPathDelivery: {
        ...golden,
        serviceListenerSets: true,
        ingress: {
          ...golden.ingress,
          internalDomain: "internal.kore.internal",
          internalGateway: { name: "kore-gateway", namespace: "kore-system" },
          externalGateway,
        },
      },
    },
    goldenComponent,
  );

test("with an issuer on the external Gateway, the golden-path arguments end with the issuer", () => {
  expect(
    listenedWithExternal({
      name: "kore-external",
      namespace: "kore-edge",
      issuer: "kore-edge-ca",
    }).slice(-2),
  ).toEqual(["--set-string", "ingress.externalGateway.issuer=kore-edge-ca"]);
});

test("with no issuer on the external Gateway, the golden-path arguments carry no issuer argument, so the render is unchanged", () => {
  const args = listenedWithExternal({
    name: "kore-external",
    namespace: "kore-edge",
  });
  expect(args.some((arg) => arg.includes("externalGateway.issuer"))).toBe(
    false,
  );
});
