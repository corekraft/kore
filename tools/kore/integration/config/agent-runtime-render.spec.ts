import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { findRoot, loadRepository } from "../../src/config/index.js";
import { helmUpgradeArgs } from "../../src/platform/index.js";
import { withAbsoluteChart } from "../../src/testing/index.js";
import {
  component,
  withoutService,
  withService,
} from "./agent-runtime-component-support.js";
import { withoutSourceHeaders } from "./golden-source-headers-support.js";
import {
  chartFailure,
  chartRender,
  egressOf,
  expectGrantsEnvironment,
  expectGrantsVolumesAndMounts,
  gatewayGrantsEgressRule,
  gatewayRealmEgressRule,
  golden,
  grantsEgressRule,
  grantsGatewayValues,
  grantsOn,
  grantsValues,
  helmWithoutServiceImage,
  podOf,
  realmEgressRule,
  refusal,
  release,
  renderedFiles,
  run,
  setStrings,
  withGrant,
} from "./agent-runtime-render-support.js";

test.each(["local", "nonprod", "prod", "vps", "managed-example"])(
  "platform render of %s succeeds with the flag of the service off, and writes no file for it",
  async (environment) => {
    const files = await renderedFiles(
      withoutService(await loadRepository(environment)),
    );

    expect(files).not.toContain(`${release}.yaml`);
    expect(files.length).toBeGreaterThan(0);
  },
);

test("platform render refuses the service with the flag on and no image digest", async () => {
  const repository = withService(await loadRepository("nonprod"));

  await expect(
    renderedFiles(repository, helmWithoutServiceImage),
  ).rejects.toThrow(refusal);
});

test("the install of platform up refuses the service with the flag on and no image digest", async () => {
  const repository = withService(await loadRepository("nonprod"));
  const service = component(repository, release);
  const install = helmUpgradeArgs(repository, service);
  const values = install
    .slice(install.indexOf("--timeout") + 2)
    .filter((argument) => argument !== "--rollback-on-failure");

  await expect(
    run(
      "helm",
      withAbsoluteChart(repository, service, [
        "template",
        service.name,
        install[3]!,
        "--namespace",
        service.namespace,
        ...values,
        "--set-string",
        "service.image=",
      ]),
      { cwd: repository.root },
    ),
  ).rejects.toThrow(refusal);
});

test("with the flag agent-runtime-grants off, the chart renders main byte for byte, also with every Grants value set", async () => {
  const expected = (
    await readFile(join(await findRoot(), golden), "utf8")
  ).trimEnd();
  expect(withoutSourceHeaders(await chartRender()).trimEnd()).toBe(expected);
  const off = await chartRender(
    "--set",
    "features.agent-runtime-grants=false",
    ...setStrings(...grantsValues),
  );
  expect(withoutSourceHeaders(off).trimEnd()).toBe(expected);
});

test("with the flag on and every Grants value set, the pod gets the Grants env, mounts and projected token, and the network policy adds only the realm and Grants rules", async () => {
  const stdout = await chartRender(...grantsOn(...grantsValues));

  expectGrantsEnvironment(stdout);
  expectGrantsVolumesAndMounts(stdout);

  const base = egressOf(
    await chartRender("--set", "features.agent-runtime-grants=false"),
  );
  expect(egressOf(stdout)).toEqual([
    ...base,
    grantsEgressRule,
    realmEgressRule,
  ]);
});

test("with a Grants scope set, the pod gets AGENTRUNTIME_GRANTS_SCOPE", async () => {
  const stdout = await chartRender(...grantsOn(...grantsValues));
  const environment = Object.fromEntries(
    podOf(stdout).containers[0]!.env.map((entry) => [entry.name, entry.value]),
  );
  expect(environment.AGENTRUNTIME_GRANTS_SCOPE).toBe("made-up-scope");
});

test("with an empty Grants scope, the pod gets no AGENTRUNTIME_GRANTS_SCOPE variable", async () => {
  const stdout = await chartRender(
    ...grantsOn(...grantsValues.filter(([name]) => name !== "grants.scope")),
  );
  const environment = Object.fromEntries(
    podOf(stdout).containers[0]!.env.map((entry) => [entry.name, entry.value]),
  );
  expect(environment).not.toHaveProperty("AGENTRUNTIME_GRANTS_SCOPE");
});

test("refuses a Grants token audience that is not the realm issuer, and says why", async () => {
  const failure = await chartFailure(
    ...grantsOn(...withGrant("grants.tokenAudience", "grants")),
  );
  expect(failure).toContain("grants.tokenAudience is grants");
  expect(failure).toContain(
    "Keycloak checks the projected ServiceAccount token against the realm issuer",
  );
  expect(failure).toContain("https://keycloak.example/realms/platform");
});

test("refuses an empty Grants suborg, naming grants.suborg and why", async () => {
  const failure = await chartFailure(
    ...grantsOn(...withGrant("grants.suborg", "")),
  );
  expect(failure).toContain("grants.suborg is empty");
  expect(failure).toContain(
    "A blank suborg would let the service start sandboxes in any suborg",
  );
});

test.each([
  ["grants.baseUrl", "http://grants.made-up.example.invalid"],
  ["grants.realmTokenUrl", "http://realm.made-up.example.invalid/token"],
])(
  "refuses %s that does not start with https, naming the value and why",
  async (name, bad) => {
    const failure = await chartFailure(...grantsOn(...withGrant(name, bad)));
    expect(failure).toContain(`${name} is ${bad}`);
    expect(failure).toContain(`${name} must be an https address`);
  },
);

test.each([
  ["grants.grantsEgress.namespace", "grants.baseUrl"],
  ["grants.realmEgress.namespace", "grants.realmTokenUrl"],
])(
  "with the flag on and no %s, the render fails, names the address it answers and the gateway pods",
  async (missing, address) => {
    const present = grantsValues.filter(([name]) => name !== missing);
    const failure = await chartFailure(...grantsOn(...present));
    expect(failure).toContain(`the pods that answer the address of ${address}`);
    expect(failure).toContain("those are the gateway pods");
  },
);

test("with the flag on and the gateway form, both Grants rules select the gateway pods by gateway.networking.k8s.io/gateway-name", async () => {
  const stdout = await chartRender(...grantsOn(...grantsGatewayValues));

  const base = egressOf(
    await chartRender("--set", "features.agent-runtime-grants=false"),
  );
  expect(egressOf(stdout)).toEqual([
    ...base,
    gatewayGrantsEgressRule,
    gatewayRealmEgressRule,
  ]);
});

test("with the flag on and the direct pod form, both Grants rules select the pods by app.kubernetes.io/name", async () => {
  const stdout = await chartRender(...grantsOn(...grantsValues));

  const base = egressOf(
    await chartRender("--set", "features.agent-runtime-grants=false"),
  );
  expect(egressOf(stdout)).toEqual([
    ...base,
    grantsEgressRule,
    realmEgressRule,
  ]);
});

test.each([
  ["grants.grantsEgress", "grants.baseUrl"],
  ["grants.realmEgress", "grants.realmTokenUrl"],
])(
  "refuses %s that sets both gateway and podLabel, naming both fields and the fix",
  async (block, address) => {
    const failure = await chartFailure(
      ...grantsOn(...grantsValues, [`${block}.gateway`, "kore-gateway"]),
    );
    expect(failure).toContain(
      `The feature agent-runtime-grants is on, and ${block}.gateway and ${block}.podLabel both have a value. Keep ${block}.gateway when the address of ${address} goes through the gateway, or keep ${block}.podLabel when the pods that answer it carry the label app.kubernetes.io/name. Set the other field to an empty string, or keep the feature off.`,
    );
  },
);

test.each([
  ["grants.grantsEgress", "grants.baseUrl"],
  ["grants.realmEgress", "grants.realmTokenUrl"],
])(
  "refuses %s that sets neither gateway nor podLabel, naming both fields and the fix",
  async (block, address) => {
    const failure = await chartFailure(
      ...grantsOn(...grantsValues.filter(([name]) => name !== `${block}.podLabel`)),
    );
    expect(failure).toContain(
      `The feature agent-runtime-grants is on, and ${block}.gateway and ${block}.podLabel both are empty. Set ${block}.gateway to the name of the gateway when the address of ${address} goes through the gateway, or set ${block}.podLabel to the label value app.kubernetes.io/name of the pods that answer that address, or keep the feature off.`,
    );
  },
);

test.each(
  grantsValues.map(([name]) => name).filter((name) => name !== "grants.scope"),
)(
  "with the flag on and no %s, the render fails and names that value",
  async (missing) => {
    const present = grantsValues.filter(([name]) => name !== missing);

    await expect(chartRender(...grantsOn(...present))).rejects.toThrow(missing);
  },
);
