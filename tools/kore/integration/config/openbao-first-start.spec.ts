import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { chmod, mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import { componentValues, loadRepository } from "../../src/config/index.js";
import { renderChart, yamlDocuments } from "../../src/testing/index.js";

type Doc = {
  kind?: string;
  metadata?: { name?: string };
  data?: Record<string, unknown>;
  spec?: { template?: { spec?: { containers?: { image?: string }[] } } };
};

const run = promisify(execFile);
const overlays = ["local", "nonprod"];
const auditPath = "/openbao/audit/audit.log";
const probePath = "sys/policies/acl/audit-block-probe";
const memorySealInput = "infra/environments/common/values/openbao-memory-seal.yaml";
const registration = /^service_registration "kubernetes" \{\}\n?/m;
const initialized = /root token generated|failed to initialize/;
const leaderWaitMs = 240_000;
const auditStanza =
  /^audit "file" "file" \{\s+options \{\s+file_path = "\/openbao\/audit\/audit\.log"\s+\}\s+\}/m;

const probeBlock = [
  'initialize "policy" {',
  '  request "write-probe" {',
  '    operation = "update"',
  `    path = "${probePath}"`,
  "    data = {",
  '      policy = "path \\"secret/*\\" { capabilities = [\\"read\\"] }"',
  "    }",
  "  }",
  "}",
  "",
].join("\n");

type Rendered = { root: string; hcl: string; image: string };
type Server = { name: string; dir: string };

const isRequest = (line: string): boolean => line.includes('"type":"request"');
const isProbe = (line: string): boolean =>
  isRequest(line) && line.includes(probePath);

function withoutRegistration(hcl: string): string {
  assert.match(hcl, registration, "the rendered config names the registration");
  return hcl.replace(registration, "");
}

async function render(overlay: string): Promise<Rendered> {
  const base = await loadRepository(overlay);
  const environment = {
    ...base.environment,
    features: { ...base.environment.features, openbao: true },
  };
  const component = base.catalog.components.find(
    ({ name }) => name === "openbao",
  );
  assert.ok(component, "openbao is a catalog component");
  const inputs = [
    ...new Set([
      ...(environment.componentValues?.[component.name] ?? []),
      memorySealInput,
    ]),
  ];
  const repository = {
    ...base,
    environment: {
      ...environment,
      componentValues: {
        ...environment.componentValues,
        [component.name]: inputs,
      },
    },
  };
  assert.ok(
    componentValues(repository, component).includes(memorySealInput),
    "the install takes the memory seal file with the openbao flag on",
  );
  const docs = (await yamlDocuments(
    await renderChart(repository, component),
  )) as Doc[];
  const configs = docs.flatMap((doc) =>
    doc?.kind === "ConfigMap"
      ? Object.values(doc.data ?? {}).filter(
          (value): value is string =>
            typeof value === "string" && value.includes('seal "static"'),
        )
      : [],
  );
  assert.equal(configs.length, 1, "one ConfigMap holds the server config");
  const [hcl] = configs;
  assert.ok(hcl, "the ConfigMap holds the server config text");
  const statefulSet = docs.find(
    (doc) => doc?.kind === "StatefulSet" && doc.metadata?.name === "openbao",
  );
  const image = statefulSet?.spec?.template?.spec?.containers?.[0]?.image;
  assert.ok(image, "the openbao StatefulSet names its pinned image");
  return { root: repository.root, hcl, image };
}

async function start(
  rendered: Rendered,
  overlay: string,
  label: string,
  hcl: string,
): Promise<Server> {
  const name = `kore-openbao-first-start-${overlay}-${label}-${randomBytes(3).toString("hex")}`;
  const dir = join(rendered.root, ".kore", "tmp", "openbao-first-start", name);
  const key = join(dir, "seal", "static-seal.key");
  await mkdir(join(dir, "seal"), { recursive: true });
  await writeFile(join(dir, "server.hcl"), hcl);
  await writeFile(key, randomBytes(32));
  await chmod(key, 0o644);
  await run("docker", [
    "run",
    "-d",
    "--name",
    name,
    "--network",
    "none",
    "-e",
    "BAO_LOG_LEVEL=trace",
    "-e",
    "BAO_API_ADDR=http://127.0.0.1:8200",
    "-e",
    "BAO_CLUSTER_ADDR=https://127.0.0.1:8201",
    "--tmpfs",
    "/openbao/data",
    "--tmpfs",
    "/openbao/audit",
    "-v",
    `${join(dir, "server.hcl")}:/openbao/userconfig/server.hcl:ro`,
    "-v",
    `${join(dir, "seal")}:/openbao/seal:ro`,
    rendered.image,
    "server",
    "-config=/openbao/userconfig/server.hcl",
  ]);
  return { name, dir };
}

async function logs(server: Server): Promise<string> {
  const { stdout, stderr } = await run("docker", ["logs", server.name], {
    maxBuffer: 256 * 1024 * 1024,
  });
  return `${stdout}${stderr}`;
}

async function auditLines(server: Server): Promise<string[]> {
  try {
    const { stdout } = await run(
      "docker",
      ["exec", server.name, "cat", auditPath],
      { maxBuffer: 64 * 1024 * 1024 },
    );
    return stdout.split("\n").filter(Boolean);
  } catch {
    return [];
  }
}

async function stop(server: Server): Promise<void> {
  await run("docker", ["rm", "-f", server.name]).catch(() => undefined);
  await rm(server.dir, { recursive: true, force: true });
}

function checkAfterLeader(log: string): boolean {
  const leader = log.indexOf("entering leader state");
  return leader >= 0 && log.indexOf("is the server initialized?", leader) >= 0;
}

async function until<T>(
  check: () => Promise<T | undefined>,
  timeoutMs: number,
): Promise<T | undefined> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await check();
    if (value !== undefined) {
      return value;
    }
    if (Date.now() >= deadline) {
      return undefined;
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
}

for (const overlay of overlays) {
  test.concurrent(`${overlay}: with the memory seal file as the spec's named input, since no overlay on main renders it, the server configuration declares the file audit device in an audit stanza at the audit log path, and holds no initialize block`, async () => {
    const { hcl } = await render(overlay);
    assert.equal(hcl.match(/^initialize "/gm), null);
    assert.match(hcl, auditStanza);
  });

  test.concurrent(`${overlay}: the rendered values alone stay uninitialised, with no root token, no initialize failure and no audit request (the container copy drops only the service_registration block)`, async () => {
    const rendered = await render(overlay);
    const server = await start(
      rendered,
      overlay,
      "base",
      withoutRegistration(rendered.hcl),
    );
    try {
      const reached = await until(
        async () => (checkAfterLeader(await logs(server)) ? true : undefined),
        leaderWaitMs,
      );
      assert.ok(
        reached,
        "the server logged its initialization check after the leader election",
      );
      const log = await logs(server);
      assert.match(log, /is the server initialized\?/);
      assert.doesNotMatch(log, initialized);
      assert.deepEqual((await auditLines(server)).filter(isRequest), []);
    } finally {
      await stop(server);
    }
  }, 300_000);

  test.concurrent(`${overlay}: the rendered values plus one test-only initialize block start, and the audit file holds the probe request line (the container copy drops only the service_registration block)`, async () => {
    const rendered = await render(overlay);
    const server = await start(
      rendered,
      overlay,
      "probe",
      `${withoutRegistration(rendered.hcl)}\n${probeBlock}`,
    );
    try {
      const outcome = await until(
        async () => {
          const log = await logs(server);
          if (/failed to initialize/.test(log)) {
            return { log, audit: [] };
          }
          const audit = await auditLines(server);
          return audit.some(isProbe) ? { log, audit } : undefined;
        },
        300_000,
      );
      assert.ok(outcome, "the probe request reached the audit file in time");
      assert.doesNotMatch(outcome.log, /failed to initialize/);
      assert.ok(outcome.audit.some(isProbe));
    } finally {
      await stop(server);
    }
  }, 360_000);
}
