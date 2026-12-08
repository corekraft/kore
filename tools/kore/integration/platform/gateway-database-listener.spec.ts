import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { test } from "vitest";
import {
  ingressFlag,
  loadRepository,
  validateRepository,
  type Repository,
  internalGateway,
} from "../../src/config/index.js";
import {
  generatedPorts,
  merge,
  overlayPorts,
  render,
} from "./gateway-service-support.js";
import { helmTemplateArgs } from "../../src/platform/index.js";
import {
  withAbsoluteChart,
  withGatewayFlagsOff,
} from "../../src/testing/index.js";
import { escapeRegExp, localPlatform } from "../local-platform-support.js";

const databaseRoutesFlag = "database-routes";

function withDatabaseRoutes(repository: Repository, on: boolean): Repository {
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: {
        ...repository.environment.features,
        [databaseRoutesFlag]: on,
      },
    },
  };
}

function withClass(repository: Repository, gatewayClass: string): Repository {
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: {
        ...repository.environment.features,
        [ingressFlag]: gatewayClass === "agentgateway",
      },
    },
  };
}

const postgresPort = 5432;

test.each(["agentgateway", "istio"])(
  "with database-routes off the %s Gateway renders no passthrough listener, Service port or node port, exactly as it rendered before the flag existed",
  async (gatewayClass) => {
    const base = withClass(
      withGatewayFlagsOff(await loadRepository("local")),
      gatewayClass,
    );
    const off = render(withDatabaseRoutes(base, false));
    const { [databaseRoutesFlag]: _declared, ...features } =
      base.environment.features ?? {};
    const undeclared = render({
      ...base,
      environment: { ...base.environment, features },
    });
    assert.equal(off, undeclared);
    assert.doesNotMatch(off, /5432|Passthrough|postgres|protocol: TLS/);
    assert.doesNotMatch(off, new RegExp(`nodePort: 30432`));
  },
);

test.each(["agentgateway", "istio"])(
  "with database-routes on the %s Gateway, its Service port, node port and the loopback mapping agree on 5432",
  async (gatewayClass) => {
    const repository = withDatabaseRoutes(
      withClass(
        withGatewayFlagsOff(await loadRepository("local")),
        gatewayClass,
      ),
      true,
    );
    const output = render(repository);
    const { domain, organizationId } = repository.environment.platform;
    const wildcard = `*.${organizationId}.${domain}`.replace(/[.*]/g, "\\$&");
    assert.match(
      output,
      new RegExp(
        `- name: postgres\\s+hostname: "${wildcard}"\\s+port: ${postgresPort}\\s+protocol: TLS\\s+tls:\\s+mode: Passthrough\\s+allowedRoutes:`,
      ),
    );
    const mapping = repository.environment.k3d?.ports.find(
      (p) => p.hostPort === postgresPort,
    );
    assert.ok(mapping, "the k3d block maps host port 5432");
    assert.equal(mapping.hostAddress, "127.0.0.1");
    assert.equal(mapping.featureFlag, databaseRoutesFlag);
    const published = overlayPorts(output).find((p) => p.port === postgresPort);
    assert.deepEqual(published, {
      name: "postgres",
      port: postgresPort,
      nodePort: mapping.loadBalancerPort,
    });
    const merged = merge(
      generatedPorts(
        gatewayClass,
        internalGateway(repository.environment).port,
        postgresPort,
      ),
      overlayPorts(output),
    );
    assert.deepEqual(
      merged.filter((p) => !p.name),
      [],
      "every Service port needs a name once the Service has more than one",
    );
    assert.equal(
      new Set(merged.map((p) => p.name)).size,
      merged.length,
      "port names are unique",
    );
    assert.equal(
      merged.filter((p) => p.port === postgresPort).length,
      1,
      "one Service port serves the listener",
    );
  },
);

test("the 5432 mapping is declared in the overlay, on loopback, behind the flag, and the overlay validates with it", async () => {
  const repository = await loadRepository("local");
  await validateRepository(repository);
  const mappings = (repository.environment.k3d?.ports ?? []).filter(
    (p) => p.hostPort === postgresPort,
  );
  assert.deepEqual(
    mappings.map(({ hostAddress, protocol, featureFlag, optOut }) => ({
      hostAddress,
      protocol,
      featureFlag,
      optOut,
    })),
    [
      {
        hostAddress: "127.0.0.1",
        protocol: undefined,
        featureFlag: databaseRoutesFlag,
        optOut: undefined,
      },
    ],
  );
  assert.equal(repository.environment.features?.[databaseRoutesFlag], true);
});

test("database-routes is on in local and off in managed-example", async () => {
  const expected = { local: true, "managed-example": false } as const;
  for (const name of ["local", "managed-example"] as const) {
    const repository = await loadRepository(name);
    assert.equal(
      repository.environment.features?.[databaseRoutesFlag],
      expected[name],
      name,
    );
  }
});

test("an environment with no Gateway service renders the passthrough listener without a Service overlay when database-routes is on", async () => {
  const repository = withDatabaseRoutes(
    await loadRepository("managed-example"),
    true,
  );
  const output = render(repository);
  assert.match(output, /- name: postgres/);
  assert.doesNotMatch(output, /NodePort|parametersRef|nodePort/);
});

test("the platform chart names no k3d and no host address for the database listener", async () => {
  const repository = await loadRepository("local");
  const chart = `${repository.root}/infra/charts/platform-config`;
  for (const file of ["values.yaml", "templates/gateway.yaml"]) {
    assert.doesNotMatch(
      await readFile(`${chart}/${file}`, "utf8"),
      /k3d|127\.0\.0\.1/i,
    );
  }
});

function renderWith(repository: Repository, ...set: string[]): string {
  const component = repository.catalog.components.find(
    (c) => c.name === "kore-platform-config",
  )!;
  return execFileSync(
    "helm",
    [
      ...withAbsoluteChart(
        repository,
        component,
        helmTemplateArgs(repository, component),
      ),
      ...set,
    ],
    { cwd: repository.root, encoding: "utf8" },
  );
}

function declare(names: string[], domain: string): string[] {
  return ["--set-json", `suborgListeners=${JSON.stringify({ names, domain })}`];
}

function listenerNames(output: string): string[] {
  return [...output.matchAll(/^ {4}- name: (\S+)$/gm)].map((m) => m[1]!);
}

function withoutSuborgListeners(output: string): string {
  return output
    .split(/\n(?=    - name: )/)
    .filter((piece) => !piece.startsWith("    - name: https-suborg-"))
    .join("\n");
}

function suborgListener(name: string, domain: string, port: number): RegExp {
  return new RegExp(
    [
      `    - name: https-suborg-${name}`,
      `      hostname: "\\*\\.${name}\\.${escapeRegExp(domain)}"`,
      `      port: ${port}`,
      "      protocol: HTTPS",
      "      tls:",
      "        mode: Terminate",
      "        certificateRefs:",
      `          - \\{kind: Secret, name: suborg-listener-${name}-tls\\}`,
      "      allowedRoutes:",
      `        namespaces: \\{from: Selector, selector: \\{matchLabels: \\{platform\\.kore\\.dev/shared-gateway: "true", platform\\.kore\\.dev/organization: "${name}"\\}\\}\\}`,
    ].join("\\n"),
  );
}

async function localWithNoSuborgDeclared(): Promise<Repository> {
  const repository = await loadRepository("local");
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: {
        ...repository.environment.features,
        "suborg-gateway-listeners": false,
      },
    },
  };
}

test("with no suborg declared, the shared Gateway renders no suborg listener", async () => {
  const repository = await localWithNoSuborgDeclared();
  const output = renderWith(repository);
  assert.deepEqual(
    listenerNames(output).filter((n) => n.startsWith("https-suborg-")),
    [],
  );
  assert.doesNotMatch(output, /suborg-listener/);
});

test("each declared suborg gets one listener on the shared Gateway for its wildcard, terminating TLS with its own Secret and admitting only routes labelled for its organization", async () => {
  const repository = await localWithNoSuborgDeclared();
  const { domain } = await localPlatform();
  const { port } = internalGateway(repository.environment);
  const output = renderWith(repository, ...declare(["canary"], domain));
  assert.match(output, suborgListener("canary", domain, port));
});

test("two declared suborgs get two listeners, each with its own hostname, Secret and selector, in the declared order, and the other listeners stay as they are", async () => {
  const repository = await localWithNoSuborgDeclared();
  const { domain } = await localPlatform();
  const { port } = internalGateway(repository.environment);
  const base = renderWith(repository);
  const output = renderWith(repository, ...declare(["canary", "shop"], domain));
  assert.match(output, suborgListener("canary", domain, port));
  assert.match(output, suborgListener("shop", domain, port));
  const names = listenerNames(output);
  assert.deepEqual(
    names.filter((n) => n.startsWith("https-suborg-")),
    ["https-suborg-canary", "https-suborg-shop"],
  );
  assert.deepEqual(
    names.filter((n) => !n.startsWith("https-suborg-")),
    listenerNames(base),
  );
  assert.equal(withoutSuborgListeners(output), base);
});

test("with service-listener-sets on, no suborg listener renders even when suborgs are declared, since the ListenerSets own those names", async () => {
  const repository = await localWithNoSuborgDeclared();
  const { domain } = await localPlatform();
  const output = renderWith(
    repository,
    "--set",
    "features.service-listener-sets=true",
    ...declare(["canary"], domain),
  );
  assert.deepEqual(
    listenerNames(output).filter((n) => n.startsWith("https-suborg-")),
    [],
  );
  assert.doesNotMatch(output, /suborg-listener/);
});

test("a declared suborg without the platform domain fails the render, naming suborgListeners.domain", async () => {
  const repository = await localWithNoSuborgDeclared();
  assert.throws(
    () => renderWith(repository, ...declare(["canary"], "")),
    /suborgListeners\.domain/,
  );
});
