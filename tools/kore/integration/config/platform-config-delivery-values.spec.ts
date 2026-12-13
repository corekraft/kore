import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";
import {
  failure,
  handedOver,
  render,
} from "./platform-config-delivery-chart-support.js";
import { localPlatform } from "../local-platform-support.js";

const platform = await localPlatform();

type Gateway = {
  hostname?: string;
  port?: number;
  service?: { type?: string; nodePort?: number };
};
type Values = {
  gateway?: Gateway;
  features?: Record<string, boolean>;
  secrets?: { storeName?: string };
};

function valuesObject(doc: string): Values | undefined {
  const line = /^ {6}valuesObject: (.+)$/m.exec(doc)?.[1];
  return line === undefined ? undefined : JSON.parse(line);
}

const overlayFile = async () =>
  readFile(
    join(
      await findRoot(),
      "infra/environments/local/values/platform-config.yaml",
    ),
    "utf8",
  );

async function platformConfig(texts: string[]): Promise<Values | undefined> {
  const docs = (
    await render(
      "--set-json",
      `releaseValues=${JSON.stringify({ "kore-platform-config": texts })}`,
    )
  ).filter((d) => /^kind: Application$/m.test(d));
  const others = docs.filter(
    (d) => !/^ {2}name: kore-platform-config$/m.test(d),
  );
  assert.equal(others.length, handedOver.length - 1);
  for (const other of others) {
    assert.equal(valuesObject(other), undefined);
  }
  return valuesObject(
    docs.find((d) => /^ {2}name: kore-platform-config$/m.test(d))!,
  );
}

test("the rendered kore-platform-config Application carries the overlay's gateway values, NodePort 30443 on the gateway port, so Argo CD renders the Gateway the Helm path does", async () => {
  const values = await platformConfig([await overlayFile()]);
  assert.equal(values?.gateway?.service?.type, "NodePort");
  assert.equal(values?.gateway?.service?.nodePort, 30443);
  assert.equal(values?.gateway?.port, platform.gatewayPort);
  assert.equal(
    values?.gateway?.hostname,
    undefined,
    "the platform domain is a parameter, not a values-file key",
  );
});

test("a release's values files merge in the order given, a later file overriding an earlier one key by key, as Helm's own --values does", async () => {
  const values = await platformConfig([
    await overlayFile(),
    '{"gateway": {"port": 9443}, "features": {"agentgateway-mesh-enrollment": true}}',
  ]);
  assert.equal(values?.gateway?.port, 9443);
  assert.equal(values?.gateway?.service?.nodePort, 30443);
  assert.deepEqual(values?.features, { "agentgateway-mesh-enrollment": true });
});

test("a later file's false, 0 and empty string override an earlier file's values, as Helm's own --values does, rather than being dropped as empty", async () => {
  const values = await platformConfig([
    await overlayFile(),
    '{"features": {"agentgateway-mesh-enrollment": true}}',
    '{"features": {"agentgateway-mesh-enrollment": false}, "gateway": {"service": {"nodePort": 0}}, "secrets": {"storeName": ""}}',
  ]);
  assert.deepEqual(values?.features, { "agentgateway-mesh-enrollment": false });
  assert.equal(values?.gateway?.service?.nodePort, 0);
  assert.equal(values?.gateway?.service?.type, "NodePort");
  assert.equal(values?.secrets?.storeName, "");
});

test("a values file that is not valid YAML fails the render, naming the release, rather than delivering an Application without its values", async () => {
  const message = await failure(platformConfig(["gateway: [unclosed"]));
  assert.match(message, /kore-platform-config/);
});

async function platformConfigApplication(...set: string[]): Promise<string> {
  const docs = (await render(...set)).filter((d) =>
    /^kind: Application$/m.test(d),
  );
  const found = docs.find((d) => /^ {2}name: kore-platform-config$/m.test(d));
  assert.ok(found, "the kore-platform-config Application renders");
  return found;
}

test("with an external issuer given, the kore-platform-config Application takes the externalGateway.issuer parameter, so Argo CD issues the external wildcard Certificate on that issuer", async () => {
  const application = await platformConfigApplication(
    "--set-string",
    "externalGatewayIssuer=letsencrypt-staging",
  );
  assert.match(
    application,
    /name: "externalGateway\.issuer"\n\s+value: "letsencrypt-staging"/,
  );
});

test("with no external issuer given, the kore-platform-config Application carries no externalGateway.issuer parameter, so its parameters are unchanged", async () => {
  const application = await platformConfigApplication();
  assert.doesNotMatch(application, /externalGateway\.issuer/);
});
