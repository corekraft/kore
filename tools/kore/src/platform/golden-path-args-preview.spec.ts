import { expect, test } from "vitest";
import { fakeComponent, fakeRepository } from "./platform-support.js";
import { goldenPathArgs } from "./golden-path-args.js";

const golden = {
  repoURL: "https://github.com/corekraft/kore.git",
  revision: "a".repeat(40),
  environment: "nonprod",
  templateImages: {},
  ingress: { platformDomain: "kore.internal", gatewayClassName: "istio" },
};

const preview = {
  suborg: "acme",
  service: "auth",
  flag: "preview-auth",
  components: {
    bff: { digest: `sha256:${"1".repeat(64)}`, attestation: "attestation" },
  },
};

const argsFor = (values: object) =>
  goldenPathArgs(
    {
      ...fakeRepository(),
      goldenPathDelivery: { ...golden, ...values },
    },
    fakeComponent({ name: "kore-golden-path-delivery" }),
  );

const mentionsPreview = (args: string[]) =>
  args.some((arg) => arg.startsWith("preview="));

test("with preview in the values, the arguments carry the preview as JSON, so the chart renders its preview Application", () => {
  const args = argsFor({ appDelivery: true, preview });
  const at = args.indexOf(`preview=${JSON.stringify(preview)}`);
  expect(at).toBeGreaterThan(0);
  expect(args[at - 1]).toBe("--set-json");
});

test("without preview in the values, the arguments carry no preview argument, so the render is unchanged", () => {
  expect(mentionsPreview(argsFor({ appDelivery: true }))).toBe(false);
});
