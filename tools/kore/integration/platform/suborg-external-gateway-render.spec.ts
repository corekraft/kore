import assert from "node:assert/strict";
import { test } from "vitest";
import {
  composition,
  grantPolicies,
  named,
  render,
  renderStep,
  stepTemplate,
  suborg,
  networkOn,
  suborgOn,
} from "./suborg-render-support.js";

const externalOn = ["--set", "features.external-gateway=true"];

async function suborgDefaultDeny(extra: string[]): Promise<string> {
  const step = stepTemplate(
    composition(
      render(...suborgOn(false), ...networkOn, ...extra),
      "organization-local",
    ),
    "compose-suborg-network-policies",
  );
  const rendered = await renderStep(step, suborg);
  return named(rendered, "NetworkPolicy", "suborg-default-deny-ingress")!;
}

test("with external-gateway on the suborg default-deny ingress admits the external shared gateway beside the internal one", async () => {
  const deny = await suborgDefaultDeny(externalOn);
  assert.match(
    deny,
    /gateway\.networking\.k8s\.io\/gateway-name: kore-gateway$/m,
  );
  assert.match(
    deny,
    /gateway\.networking\.k8s\.io\/gateway-name: kore-gateway-external$/m,
  );
});

test("with external-gateway off the suborg default-deny ingress names no external gateway", async () => {
  const deny = await suborgDefaultDeny([]);
  assert.doesNotMatch(deny, /kore-gateway-external/);
});

test("with external-gateway on a grant's AuthorizationPolicy admits the external gateway's identity beside the internal one", async () => {
  const policy = named(
    await grantPolicies("leads", "api", ["ops/reports"], externalOn),
    "AuthorizationPolicy",
    "leads--grants",
  )!;
  assert.match(
    policy,
    /principals: \["cluster\.local\/ns\/kore-system\/sa\/kore-gateway"\]/,
  );
  assert.match(
    policy,
    /principals: \["cluster\.local\/ns\/kore-system\/sa\/kore-gateway-external"\]/,
  );
});

test("with external-gateway off a grant's AuthorizationPolicy names no external gateway identity", async () => {
  const policy = named(
    await grantPolicies("leads", "api", ["ops/reports"]),
    "AuthorizationPolicy",
    "leads--grants",
  )!;
  assert.doesNotMatch(policy, /kore-gateway-external/);
});
