import { expect, test } from "vitest";
import { fakeComponent, fakeRepository } from "./platform-support.js";
import { goldenPathArgs } from "./golden-path-args.js";

const golden = {
  repoURL: "https://github.com/corekraft/kore.git",
  revision: "a".repeat(40),
  environment: "nonprod",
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

function argsWith(extra: Record<string, unknown>, databases: boolean) {
  return goldenPathArgs(
    {
      ...fakeRepository({
        features: { "golden-path-databases": databases },
      }),
      goldenPathDelivery: { ...golden, ...extra },
    },
    goldenComponent,
  );
}

test("with the databases flag on and appMigrations, the arguments pass the names as a JSON array, so the chart reads the list", () => {
  const args = argsWith({ appMigrations: ["ledger", "undercurrent"] }, true);

  expect(args).toContain('appMigrations=["ledger","undercurrent"]');
  expect(
    args[args.indexOf('appMigrations=["ledger","undercurrent"]') - 1],
  ).toBe("--set-json");
});

test("with the databases flag off, no appMigrations argument is passed, even when the list exists", () => {
  const args = argsWith({ appMigrations: ["ledger"] }, false);

  expect(args.some((arg) => arg.includes("appMigrations"))).toBe(false);
});

test("without appMigrations, the arguments carry no appMigrations argument, so the render is unchanged", () => {
  expect(argsWith({}, true).some((arg) => arg.includes("appMigrations"))).toBe(
    false,
  );
});
