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

test("with dynamicDdlCredential on, the golden-path arguments carry the dynamicDdlCredential pair, so the sync adds the credential feature to each migration", () => {
  const args = goldenPathArgs(
    {
      ...fakeRepository(),
      goldenPathDelivery: { ...golden, dynamicDdlCredential: true },
    },
    goldenComponent,
  );
  const at = args.indexOf("dynamicDdlCredential=true");
  expect(args.slice(at - 1, at + 1)).toEqual([
    "--set",
    "dynamicDdlCredential=true",
  ]);
});

test("with dynamicDdlCredential off, the golden-path arguments carry no dynamicDdlCredential argument, so the flag-off render is unchanged", () => {
  const args = goldenPathArgs(
    {
      ...fakeRepository(),
      goldenPathDelivery: { ...golden },
    },
    goldenComponent,
  );
  expect(args.some((arg) => arg.includes("dynamicDdlCredential"))).toBe(false);
});
