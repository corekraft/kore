import { expect, test } from "vitest";
import { fakeComponent, fakeRepository } from "./platform-support.js";
import { goldenPathArgs } from "./golden-path-args.js";

const checkedOut = "a".repeat(40);
const named = "b".repeat(40);

const golden = {
  repoURL: "https://github.com/corekraft/kore.git",
  revision: checkedOut,
  environment: "nonprod",
  templateImages: {},
  ingress: { platformDomain: "kore.internal", gatewayClassName: "istio" },
};

const goldenComponent = fakeComponent({ name: "kore-golden-path-delivery" });

test("with a sharedVersion named in the environment, the golden-path arguments give the chart that version, so both shared folders render at it", () => {
  const args = goldenPathArgs(
    {
      ...fakeRepository({ name: "nonprod", sharedVersion: named }),
      goldenPathDelivery: { ...golden },
    },
    goldenComponent,
  );
  const at = args.indexOf(`sharedVersion=${named}`);
  expect(args.slice(at - 1, at + 1)).toEqual([
    "--set-string",
    `sharedVersion=${named}`,
  ]);
});

test("with no sharedVersion in the environment, the golden-path arguments give the chart none, so the render is unchanged", () => {
  const args = goldenPathArgs(
    {
      ...fakeRepository({ name: "nonprod" }),
      goldenPathDelivery: { ...golden },
    },
    goldenComponent,
  );
  expect(args.filter((arg) => arg.startsWith("sharedVersion="))).toEqual([]);
});
