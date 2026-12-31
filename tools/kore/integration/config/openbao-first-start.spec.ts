import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { chmod, mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import { componentValues, loadRepository, type Repository } from "../../src/config/index.js";
import { renderChart, yamlDocuments } from "../../src/testing/index.js";
import { auditLines as readAuditLines, type Exec } from "./openbao-audit-lines-support.js";

type Doc = {
  kind?: string;
  metadata?: { name?: string };
  data?: Record<string, unknown>;
  spec?: { template?: { spec?: { containers?: { image?: string }[] } } };
};
type Features = Record<string, boolean>;
type Rendered = { root: string; hcl: string; image: string };
type Server = { name: string; dir: string };
type StartOptions = { seal?: string; data?: string; serviceAccount?: string };
type Folder = { root: string; data: string; config: string; options: StartOptions };
type Inspect = (server: Server, log: string, audit: string[]) => Promise<void>;

const run = promisify(execFile);
const overlays = ["local", "nonprod"];
const auditPath = "/openbao/audit/audit.log";
const probePath = "sys/policies/acl/audit-block-probe";
const memorySealInput = "infra/environments/common/values/openbao-memory-seal.yaml";
const operatorLogin = "openbao-operator-login";
const serviceAccountPath = "/var/run/secrets/kubernetes.io/serviceaccount";
const initializeBlocks = ["bootstrap-auth", "bootstrap-config", "bootstrap-policy", "bootstrap-role"];
const bootstrapPaths = ["sys/auth/bootstrap", "auth/bootstrap/config", "sys/policies/acl/bootstrap", "auth/bootstrap/role/bootstrap"];
const lastBlock = initializeBlocks[initializeBlocks.length - 1] ?? "";
const registration = /^service_registration "kubernetes" \{\}\n?/m;
const initialized = /root token generated|failed to initialize/;
const auditStanza = /^audit "file" "file" \{\s+options \{\s+file_path = "\/openbao\/audit\/audit\.log"\s+\}\s+\}/m;
const probeBlock = `initialize "policy" {
  request "write-probe" {
    operation = "update"
    path = "${probePath}"
    data = {
      policy = "path \\"secret/*\\" { capabilities = [\\"read\\"] }"
    }
  }
}
`;

const isRequest = (line: string): boolean => line.includes('"type":"request"');
const isProbe = (line: string): boolean => isRequest(line) && line.includes(probePath);

function withFeatures(repository: Repository, features: Features): Repository {
  return { ...repository, environment: { ...repository.environment, features: { ...repository.environment.features, ...features } } };
}

function withoutRegistration(hcl: string): string {
  assert.match(hcl, registration, "the rendered config names the registration");
  return hcl.replace(registration, "");
}

async function render(overlay: string, features: Features): Promise<Rendered> {
  const base = withFeatures(await loadRepository(overlay), { ...features, openbao: true });
  const component = base.catalog.components.find(({ name }) => name === "openbao");
  assert.ok(component, "openbao is a catalog component");
  const inputs = [...new Set([...(base.environment.componentValues?.[component.name] ?? []), memorySealInput])];
  const componentValuesOf = { ...base.environment.componentValues, [component.name]: inputs };
  const repository = { ...base, environment: { ...base.environment, componentValues: componentValuesOf } };
  assert.ok(componentValues(repository, component).includes(memorySealInput), "the install takes the memory seal file with the openbao flag on");
  const docs = (await yamlDocuments(await renderChart(repository, component))) as Doc[];
  const configs = docs.flatMap((doc) =>
    doc?.kind === "ConfigMap"
      ? Object.values(doc.data ?? {}).filter((value): value is string => typeof value === "string" && value.includes('seal "static"'))
      : [],
  );
  assert.equal(configs.length, 1, "one ConfigMap holds the server config");
  const [hcl] = configs;
  assert.ok(hcl, "the ConfigMap holds the server config text");
  const statefulSet = docs.find((doc) => doc?.kind === "StatefulSet" && doc.metadata?.name === "openbao");
  const image = statefulSet?.spec?.template?.spec?.containers?.[0]?.image;
  assert.ok(image, "the openbao StatefulSet names its pinned image");
  return { root: repository.root, hcl, image };
}

async function start(rendered: Rendered, overlay: string, label: string, hcl: string, options: StartOptions = {}): Promise<Server> {
  const name = `kore-openbao-first-start-${overlay}-${label}-${randomBytes(3).toString("hex")}`;
  const dir = join(rendered.root, ".kore", "tmp", "openbao-first-start", name);
  const seal = options.seal ?? join(dir, "seal");
  const key = join(seal, "static-seal.key");
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, "server.hcl"), hcl);
  if (options.seal === undefined) {
    await mkdir(seal, { recursive: true });
    await writeFile(key, randomBytes(32));
    await chmod(key, 0o644);
  }
  const data = options.data ? ["-v", `${options.data}:/openbao/data`] : ["--tmpfs", "/openbao/data"];
  const account = options.serviceAccount ? ["-v", `${options.serviceAccount}:${serviceAccountPath}:ro`] : [];
  const env = ["BAO_LOG_LEVEL=trace", "BAO_API_ADDR=http://127.0.0.1:8200", "BAO_CLUSTER_ADDR=https://127.0.0.1:8201"];
  const mounts = [`${join(dir, "server.hcl")}:/openbao/userconfig/server.hcl:ro`, `${seal}:/openbao/seal:ro`];
  await run("docker", [
    "run", "-d", "--name", name, "--network", "none",
    ...env.flatMap((value) => ["-e", value]),
    ...data,
    "--tmpfs", "/openbao/audit",
    ...account,
    ...mounts.flatMap((mount) => ["-v", mount]),
    rendered.image, "server", "-config=/openbao/userconfig/server.hcl",
  ]);
  return { name, dir };
}

async function logs(server: Server): Promise<string> {
  const { stdout, stderr } = await run("docker", ["logs", server.name], { maxBuffer: 256 * 1024 * 1024 });
  return `${stdout}${stderr}`;
}

const auditExec: Exec = (file, args, options) => run(file, [...args], options);

async function auditLines(server: Server): Promise<string[]> {
  return readAuditLines(auditExec, server.name, auditPath);
}

async function bao(server: Server, args: string[]): Promise<string> {
  return run("docker", ["exec", "-e", "BAO_ADDR=http://127.0.0.1:8200", server.name, "bao", ...args]).then(
    () => "",
    (error: { stderr?: string }) => `${error.stderr ?? ""}`,
  );
}

async function stop(server: Server): Promise<void> {
  await run("docker", ["rm", "-f", server.name]).catch(() => undefined);
  await rm(server.dir, { recursive: true, force: true });
}

async function until<T>(check: () => Promise<T | undefined>, timeoutMs: number): Promise<T | undefined> {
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
    const { hcl } = await render(overlay, { [operatorLogin]: false });
    assert.equal(hcl.match(/^initialize "/gm), null);
    assert.match(hcl, auditStanza);
  });

  test.concurrent(`${overlay}: the rendered values alone stay uninitialised, with no root token, no initialize failure and no audit request (the container copy drops only the service_registration block)`, async () => {
    const rendered = await render(overlay, { [operatorLogin]: false });
    const server = await start(rendered, overlay, "base", withoutRegistration(rendered.hcl));
    try {
      await until(async () => (initialized.test(await logs(server)) ? true : undefined), 240_000);
      const log = await logs(server);
      assert.match(log, /is the server initialized\?/);
      assert.doesNotMatch(log, initialized);
      assert.deepEqual((await auditLines(server)).filter(isRequest), []);
    } finally {
      await stop(server);
    }
  }, 300_000);

  test.concurrent(`${overlay}: the rendered values plus one test-only initialize block start, and the audit file holds the probe request line (the container copy drops only the service_registration block)`, async () => {
    const rendered = await render(overlay, { [operatorLogin]: false });
    const hcl = `${withoutRegistration(rendered.hcl)}\n${probeBlock}`;
    const server = await start(rendered, overlay, "probe", hcl);
    try {
      const outcome = await until(async () => {
        const log = await logs(server);
        if (/failed to initialize/.test(log)) {
          return { log, audit: [] };
        }
        const audit = await auditLines(server);
        return audit.some(isProbe) ? { log, audit } : undefined;
      }, 300_000);
      assert.ok(outcome, "the probe request reached the audit file in time");
      assert.doesNotMatch(outcome.log, /failed to initialize/);
      assert.ok(outcome.audit.some(isProbe));
    } finally {
      await stop(server);
    }
  }, 360_000);
}

async function makeFolder(rendered: Rendered): Promise<Folder> {
  const root = join(rendered.root, ".kore", "tmp", "openbao-first-start", `operator-login-${randomBytes(3).toString("hex")}`);
  const seal = join(root, "seal");
  const data = join(root, "data");
  const serviceAccount = join(root, "service-account");
  await Promise.all([seal, data, serviceAccount].map((dir) => mkdir(dir, { recursive: true })));
  await chmod(data, 0o777);
  await writeFile(join(seal, "static-seal.key"), randomBytes(32));
  await chmod(join(seal, "static-seal.key"), 0o644);
  await writeFile(join(serviceAccount, "ca.crt"), "made-up-ca\n");
  await writeFile(join(serviceAccount, "token"), "made-up-token\n");
  await writeFile(join(serviceAccount, "namespace"), "made-up-namespace\n");
  return { root, data, config: withoutRegistration(rendered.hcl), options: { seal, data, serviceAccount } };
}

async function startUntil(rendered: Rendered, folder: Folder, label: string, marker: string, inspect: Inspect = async () => undefined): Promise<{ log: string; audit: string[] }> {
  const server = await start(rendered, "local", label, folder.config, folder.options);
  let text = "";
  try {
    const log = await until(async () => { text = await logs(server); return text.includes(marker) ? text : undefined; }, 240_000);
    await writeFile(join(rendered.root, ".kore", "report", `first-start-${label}.log`), text);
    assert.ok(log, `the ${label} start reached "${marker}" in time`);
    const audit = await auditLines(server);
    await inspect(server, log, audit);
    return { log, audit };
  } finally {
    await stop(server);
  }
}

function assertBlocksInOrder(log: string): void {
  assert.doesNotMatch(log, /failed to initialize/);
  const positions = initializeBlocks.map((block, index) => log.search(new RegExp(`initialize\\[${index}\\]\\.${block}\\b`)));
  positions.forEach((position) => assert.ok(position >= 0));
  assert.deepEqual([...positions].sort((a, b) => a - b), positions, "the four initialize blocks run in order");
}

async function assertLoginRefusals(server: Server, report: string): Promise<void> {
  const real = await bao(server, ["write", "auth/bootstrap/login", "role=bootstrap", "jwt=made-up-token"]);
  const unknown = await bao(server, ["write", "auth/bootstrap/login", "role=made-up-unknown", "jwt=made-up-token"]);
  await writeFile(join(report, "login-refusal-real.txt"), real);
  await writeFile(join(report, "login-refusal-unknown.txt"), unknown);
  assert.notEqual(real, "", "the login with the real role bootstrap is refused");
  assert.notEqual(unknown, "", "the login with an unknown role is refused");
  assert.match(real, /code:? 403/i);
  assert.match(real, /permission denied/);
  assert.match(unknown, /code:? 400/i);
  assert.match(unknown, /invalid role name/);
}

const cannotFindPeer = /failed to unlock initialization lock.*cannot find peer/;

function errorLines(log: string): string[] {
  return log.split("\n").filter((line) => /\bERROR\b/.test(line));
}

function assertFirstStartErrors(log: string): void {
  const errors = errorLines(log);
  assert.deepEqual(errors.filter((line) => !cannotFindPeer.test(line)), []);
  assert.ok(errors.length <= 1, "the first start prints at most one ERROR line");
}

async function clearFolder(image: string, folder: Folder): Promise<void> {
  await run("docker", [
    "run", "--rm", "--network", "none",
    "-v", `${folder.data}:/openbao/data`,
    "--entrypoint", "sh", image,
    "-c", "rm -rf /openbao/data/* /openbao/data/.[!.]*",
  ]);
  await rm(folder.root, { recursive: true, force: true });
}

async function withCleanup(body: () => Promise<void>, cleanup: () => Promise<void>): Promise<void> {
  const failed = await body().then(() => undefined, (error: unknown) => ({ error }));
  await cleanup().catch((error: unknown) => {
    if (failed === undefined) {
      throw error;
    }
  });
  if (failed !== undefined) {
    throw failed.error;
  }
}

test.concurrent("local: with the openbao-operator-login flag on, the first start runs the four initialize blocks in order with no failed-to-initialize line, the audit log holds one write of each bootstrap path, both login refusals are written to the report folder and match their codes and texts, and the first start prints at most one ERROR line, the failed-to-unlock line with cannot find peer that OpenBao v2.7.3 prints (init.go lines 269 and 303 to 307, raft.go line 773) (a made-up service-account folder stands in for the cluster)", async () => {
  const rendered = await render("local", { [operatorLogin]: true });
  initializeBlocks.forEach((block) => assert.match(rendered.hcl, new RegExp(`^initialize "${block}" \\{`, "m")));
  const folder = await makeFolder(rendered);
  await withCleanup(
    async () => {
      await startUntil(rendered, folder, "login-first", lastBlock, async (server, log, audit) => {
        assertBlocksInOrder(log);
        assert.deepEqual(bootstrapPaths.map((path) => audit.filter((line) => isRequest(line) && line.includes(`"${path}"`)).length), [1, 1, 1, 1]);
        assertFirstStartErrors(log);
        await assertLoginRefusals(server, join(rendered.root, ".kore", "report"));
      });
    },
    () => clearFolder(rendered.image, folder),
  );
}, 900_000);

test.concurrent("local: with the openbao-operator-login flag on, a second start on the same data runs none of the four initialize blocks again and writes no bootstrap path (a made-up service-account folder stands in for the cluster)", async () => {
  const rendered = await render("local", { [operatorLogin]: true });
  const folder = await makeFolder(rendered);
  await withCleanup(
    async () => {
      assertFirstStartErrors((await startUntil(rendered, folder, "second-case-first", lastBlock)).log);
      const second = await startUntil(rendered, folder, "second-case-second", "post-unseal setup");
      assert.doesNotMatch(second.log, /initialize\[\d+\]\.bootstrap-/);
      assert.doesNotMatch(second.log, /failed to initialize/);
      assert.deepEqual(second.audit.filter((line) => bootstrapPaths.some((path) => line.includes(`"${path}"`))), []);
      assert.deepEqual(errorLines(second.log), []);
    },
    () => clearFolder(rendered.image, folder),
  );
}, 900_000);
