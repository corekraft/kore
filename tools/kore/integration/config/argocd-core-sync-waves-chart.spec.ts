import assert from "node:assert/strict";
import { test } from "vitest";
import { enabledComponents, loadRepository } from "../../src/config/index.js";
import {
  failure,
  handedOver,
  render,
} from "./platform-config-delivery-chart-support.js";

const applicationNames = async (...set: string[]): Promise<string[]> =>
  (await render(...set))
    .filter((doc) => /^kind: Application$/m.test(doc))
    .map((doc) => /^ {2}name: (.+)$/m.exec(doc)![1]!);

const platformUpOrder = async (): Promise<string[]> => {
  const repository = await loadRepository("local");
  return enabledComponents(repository)
    .filter((component) => component.owner === "argocd")
    .map((component) => component.name);
};

const releaseOrderArgs = (releaseOrder: string[]) => [
  "--set-json",
  `releaseOrder=${JSON.stringify(releaseOrder)}`,
];

test("the catalog's argocd releases in platform-up order are the six the chart hands over", async () => {
  assert.deepEqual(
    [...(await platformUpOrder())].sort(),
    [...handedOver].sort(),
  );
});

test("with a release order, the Applications render in that order, the platform-up order the catalog gives", async () => {
  const order = await platformUpOrder();
  assert.deepEqual(await applicationNames(...releaseOrderArgs(order)), order);
});

test("without a release order, the Applications render in name order, as they do with the flag off", async () => {
  assert.deepEqual(await applicationNames(), [...handedOver].sort());
});

test("a release order that names a release the chart has no entry for fails the render, naming that release", async () => {
  const message = await failure(
    render(...releaseOrderArgs(["kore-no-such-release"])),
  );
  assert.match(message, /releaseOrder names kore-no-such-release/);
});
