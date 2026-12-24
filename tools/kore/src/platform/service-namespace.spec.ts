import { beforeEach, expect, test, vi } from "vitest";
import { parseAllDocuments } from "yaml";
import { featureEnabled, type Repository } from "../config/index.js";
import {
  fakeComponent,
  fakeRepository,
  fakeRunner,
} from "./platform-support.js";
import { ensureServiceNamespace } from "./service-namespace.js";

vi.mock("../config/index.js", () => ({ featureEnabled: vi.fn() }));

const service = fakeComponent({
  name: "kore-agent-runtime",
  namespace: "agent-runtime--nonprod",
});

function repository(...components: Repository["catalog"]["components"]) {
  return {
    ...fakeRepository({ kubeContext: "kore-nonprod" }),
    catalog: { components },
  } as unknown as Repository;
}

function flags(...on: string[]) {
  vi.mocked(featureEnabled).mockImplementation((_environment, flag) =>
    on.includes(flag),
  );
}

async function applied(): Promise<unknown[]> {
  const { runner, run } = fakeRunner();
  await ensureServiceNamespace(repository(service), runner);
  return parseAllDocuments(run.mock.calls[0]![2]!.input!).map((document) =>
    document.toJS(),
  );
}

beforeEach(() => {
  flags("agent-runtime-service");
});

test("creates the namespace of the service with the labels of an application namespace, restricted pod security and a default deny", async () => {
  expect(await applied()).toEqual([
    {
      apiVersion: "v1",
      kind: "Namespace",
      metadata: {
        name: "agent-runtime--nonprod",
        labels: {
          "istio.io/dataplane-mode": "ambient",
          "policy.sigstore.dev/include": "true",
          "pod-security.kubernetes.io/enforce": "restricted",
        },
      },
    },
    {
      apiVersion: "networking.k8s.io/v1",
      kind: "NetworkPolicy",
      metadata: { name: "default-deny", namespace: "agent-runtime--nonprod" },
      spec: { podSelector: {}, policyTypes: ["Ingress", "Egress"] },
    },
  ]);
});

test("with the shared Gateway on, the namespace may attach to it, as an application namespace may", async () => {
  flags("agent-runtime-service", "platform-shared-gateway");

  const [namespace] = await applied();

  expect(namespace).toMatchObject({
    metadata: { labels: { "platform.kore.dev/shared-gateway": "true" } },
  });
});

test("applies to the cluster of the environment, server side, so a second run changes nothing", async () => {
  const { runner, run } = fakeRunner();

  await ensureServiceNamespace(repository(service), runner);

  expect(run.mock.calls.map(([command, args]) => [command, args])).toEqual([
    [
      "kubectl",
      [
        "--context",
        "kore-nonprod",
        "apply",
        "--server-side",
        "--field-manager=kore-platform",
        "--filename",
        "-",
      ],
    ],
  ]);
});

test("with the flag of the service off, it changes nothing in the cluster", async () => {
  flags();
  const { runner, run } = fakeRunner();

  await ensureServiceNamespace(repository(service), runner);

  expect(run).not.toHaveBeenCalled();
});

test("with the flag on and no component of the service, it says which file to change", async () => {
  await expect(
    ensureServiceNamespace(repository(), fakeRunner().runner),
  ).rejects.toThrow(
    "No component named kore-agent-runtime. Add it to infra/catalog/components.yaml",
  );
});
