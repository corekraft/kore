import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import {
  cp,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { createServer, type ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const execFileAsync = promisify(execFile);
const root = await findRoot();
const stackDirectory = join(root, "infra/tofu/stacks/credential-provider");

async function stackFile(name: string): Promise<string> {
  return readFile(join(stackDirectory, name), "utf8");
}

async function configuration(): Promise<string> {
  const names = (await readdir(stackDirectory))
    .filter((name) => name.endsWith(".tf"))
    .sort();
  const texts = await Promise.all(names.map(stackFile));
  return texts.join("\n");
}

function variableBlock(text: string, name: string): string {
  return (
    new RegExp(`variable "${name}" \\{([\\s\\S]*?)\\n\\}`).exec(text)?.[1] ?? ""
  );
}

function resourceCount(text: string, type: string): number {
  return [...text.matchAll(new RegExp(`^resource "${type}" "`, "gm"))].length;
}

function isProcessFailure(
  error: unknown,
): error is Error & { stdout: string; stderr: string } {
  return (
    error instanceof Error &&
    "stdout" in error &&
    "stderr" in error &&
    typeof error.stdout === "string" &&
    typeof error.stderr === "string"
  );
}

async function tofu(args: readonly string[]): Promise<void> {
  try {
    await execFileAsync(
      "tofu",
      [`-chdir=${stackDirectory}`, ...args, "-no-color"],
      { timeout: 280_000, maxBuffer: 16 * 1024 * 1024 },
    );
  } catch (error) {
    if (!isProcessFailure(error)) {
      throw error;
    }
    throw new Error(
      `tofu ${args.join(" ")} failed in the credential-provider stack. Run the same command there to see the failing run.\n${error.stdout}${error.stderr}`,
    );
  }
}

test("passes its offline test, which renders the policy and the role under a mock provider", async () => {
  await tofu(["init", "-backend=false", "-input=false"]);
  await tofu(["test"]);
}, 300_000);

test("has no default suborg list, so a run without it refuses", async () => {
  assert.doesNotMatch(
    variableBlock(await stackFile("variables.tf"), "suborgs"),
    /default\s*=/,
  );
});

test("has no default target address, so a run cannot fall back to an address it did not name", async () => {
  assert.doesNotMatch(
    variableBlock(await stackFile("variables.tf"), "vault_address"),
    /default\s*=/,
  );
});

test("accepts one target name, committed in main.tf, and no variable can change it", async () => {
  assert.match(
    await stackFile("main.tf"),
    /kore_nonprod_cluster_name = "kore-nonprod"/,
  );
  assert.doesNotMatch(await stackFile("variables.tf"), /cluster_name/);
});

test("reads the cluster name through the vault provider's client, and no other HTTP client", async () => {
  const main = await stackFile("main.tf");
  assert.match(main, /data "vault_generic_secret" "target"/);
  assert.doesNotMatch(main, /data "http"/);
  assert.doesNotMatch(await stackFile("versions.tf"), /hashicorp\/http/);
});

test("the gate replaces on every plan, and the name read waits for the gate", async () => {
  const main = await stackFile("main.tf");
  assert.match(main, /resource "terraform_data" "apply_gate"/);
  assert.match(main, /depends_on\s*=\s*\[terraform_data\.apply_gate\]/);
  assert.match(main, /triggers_replace\s*=\s*uuid\(\)/);
});

test("the policy and the role wait for the name read, so no write precedes the check", async () => {
  const main = await stackFile("main.tf");
  for (const header of [
    'resource "vault_policy" "credential_provider"',
    'resource "vault_kubernetes_auth_backend_role" "credential_provider"',
  ]) {
    const block = main.slice(main.indexOf(header)).split(/\nresource /)[0] ?? "";
    assert.match(block, /depends_on\s*=\s*\[data\.vault_generic_secret\.target\]/, `${header} must wait for the name read`);
  }
});

test("the policy and the role refuse destroy, so a tofu destroy deletes neither", async () => {
  const main = await stackFile("main.tf");
  assert.equal(
    [...main.matchAll(/prevent_destroy\s*=\s*true/g)].length,
    2,
  );
  assert.match(main, /resource "vault_policy" "credential_provider"[\s\S]*?prevent_destroy\s*=\s*true/);
  assert.match(main, /resource "vault_kubernetes_auth_backend_role" "credential_provider"[\s\S]*?prevent_destroy\s*=\s*true/);
});

const koreNonprodClusterSetting = /cluster_name\s*[=:]\s*\\?"?kore-nonprod"?/;

test("recognises the cluster name setting in a YAML values file and in a server config", () => {
  assert.match(`cluster_name: kore-nonprod`, koreNonprodClusterSetting);
  assert.match(`cluster_name = "kore-nonprod"`, koreNonprodClusterSetting);
  assert.doesNotMatch(`cluster_name = "scratch-probe"`, koreNonprodClusterSetting);
  assert.match(String.raw`"config": "cluster_name = \"kore-nonprod\"\n"`, koreNonprodClusterSetting);
});

test("no prod, vps or common file names the cluster kore-nonprod, because only the nonprod server config may", async () => {
  for (const directory of [
    "infra/environments/common",
    "infra/environments/prod",
    "infra/environments/vps",
  ]) {
    for (const name of await readdir(join(root, directory), { recursive: true })) {
      const path = join(root, directory, name);
      if (!(await stat(path)).isFile()) {
        continue;
      }
      assert.doesNotMatch(
        await readFile(path, "utf8"),
        koreNonprodClusterSetting,
        `${directory}/${name} names the cluster kore-nonprod. Only the nonprod server config sets that name, and it must be merged before the first start of the nonprod OpenBao. Remove the setting from this file.`,
      );
    }
  }
});

test("declares one policy and one role, and no mount or auth method", async () => {
  const text = await configuration();
  assert.equal(resourceCount(text, "vault_policy"), 1);
  assert.equal(resourceCount(text, "vault_kubernetes_auth_backend_role"), 1);
  assert.equal(resourceCount(text, "vault_mount"), 0);
  assert.equal(resourceCount(text, "vault_auth_backend"), 0);
});

const fixedNames = [
  ["service_account_name", "credential-provider"],
  ["service_account_namespace", "kore-credential-provider"],
  ["policy_name", "kore-credential-provider"],
  ["role_name", "kore-credential-provider"],
  ["kubernetes_auth_mount", "kubernetes"],
] as const;

test("holds the ServiceAccount, its namespace, the policy, the role and the auth mount as fixed values in main.tf", async () => {
  const main = await stackFile("main.tf");
  for (const [name, value] of fixedNames) {
    assert.match(
      main,
      new RegExp(`${name}\\s*=\\s*"${value}"`),
      `${name} must be the fixed value "${value}" in main.tf`,
    );
  }
});

test("declares no variable for the ServiceAccount, its namespace, the policy, the role or the auth mount, so no run can change them", async () => {
  const variables = await stackFile("variables.tf");
  for (const [name] of fixedNames) {
    assert.doesNotMatch(
      variables,
      new RegExp(`variable "${name}" \\{`),
      `${name} is a fixed value in main.tf. Remove its variable block from variables.tf, and set the value in main.tf.`,
    );
  }
});

const operatorToken = "made-up-operator-token";
const environmentToken = "made-up-environment-token";

test("takes the operator token as one ephemeral sensitive variable with no default, and gives it to the vault provider", async () => {
  const block = variableBlock(await stackFile("variables.tf"), "operator_token");
  assert.match(block, /ephemeral\s*=\s*true/);
  assert.match(block, /sensitive\s*=\s*true/);
  assert.doesNotMatch(block, /default\s*=/);
  assert.match(await stackFile("main.tf"), /token\s*=\s*var\.operator_token/);
});

test("keeps the suborg list in git, in one named file that holds an explicit list", async () => {
  assert.match(await stackFile("kore-nonprod.tfvars"), /^suborgs\s*=\s*\[/m);
});

type OpenBaoRequest = { method: string; path: string; token: string | undefined };

type OpenBaoStub = {
  address: string;
  requests: OpenBaoRequest[];
  close: () => Promise<void>;
};

function answer(response: ServerResponse, status: number, body?: unknown): void {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(body === undefined ? undefined : JSON.stringify(body));
}

async function startOpenBaoStub(): Promise<OpenBaoStub> {
  const requests: OpenBaoRequest[] = [];
  const server = createServer((request, response) => {
    const header = request.headers["x-vault-token"];
    requests.push({
      method: request.method ?? "",
      path: (request.url ?? "").replace(/^\/v1\//, ""),
      token: typeof header === "string" ? header : undefined,
    });
    answer(response, 403, { errors: ["permission denied"] });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (typeof address !== "object" || address === null) {
    throw new Error("The OpenBao stub did not start on a local port.");
  }
  return {
    address: `http://127.0.0.1:${address.port}`,
    requests,
    close: () =>
      new Promise((resolve, reject) => {
        server.closeAllConnections();
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  };
}

async function git(cwd: string, args: readonly string[]): Promise<void> {
  await execFileAsync("git", ["-c", "commit.gpgsign=false", ...args], {
    cwd,
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "Made Up",
      GIT_AUTHOR_EMAIL: "made-up@example.invalid",
      GIT_COMMITTER_NAME: "Made Up",
      GIT_COMMITTER_EMAIL: "made-up@example.invalid",
    },
  });
}

type Checkout = { parent: string; stack: string };

async function scratchCheckout(): Promise<Checkout> {
  const parent = await mkdtemp(join(tmpdir(), "credential-provider-apply-"));
  const origin = join(parent, "origin.git");
  const directory = join(parent, "checkout");
  const stack = join(directory, "infra/tofu/stacks/credential-provider");
  await git(parent, ["init", "--quiet", "--bare", "--initial-branch=main", origin]);
  await git(parent, ["init", "--quiet", "--initial-branch=main", directory]);
  await cp(stackDirectory, stack, {
    recursive: true,
    filter: (source) => !source.split("/").includes(".terraform"),
  });
  await git(directory, ["add", "--all"]);
  await git(directory, ["commit", "--quiet", "--message", "chore: scratch copy of the stack"]);
  await git(directory, ["remote", "add", "origin", origin]);
  await git(directory, ["push", "--quiet", "origin", "main"]);
  return { parent, stack };
}

type ApplyRun = { code: number; output: string };

function runApply(stack: string, args: readonly string[], input: string): Promise<ApplyRun> {
  return new Promise((resolve) => {
    const child = execFile(
      join(stack, "apply.sh"),
      args,
      {
        cwd: stack,
        env: {
          ...process.env,
          VAULT_TOKEN: environmentToken,
          TF_VAR_operator_token: environmentToken,
        },
        timeout: 280_000,
        maxBuffer: 16 * 1024 * 1024,
      },
      (error, stdout, stderr) => {
        const code = error === null ? 0 : typeof error.code === "number" ? error.code : 1;
        resolve({ code, output: `${stdout}${stderr}` });
      },
    );
    child.stdin?.on("error", () => undefined);
    child.stdin?.end(input);
  });
}

async function withApplyFixtures(
  check: (fixture: { stack: string; openBao: OpenBaoStub }) => Promise<void>,
): Promise<void> {
  const checkout = await scratchCheckout();
  const openBao = await startOpenBaoStub();
  try {
    await check({ stack: checkout.stack, openBao });
  } finally {
    await openBao.close();
    await rm(checkout.parent, { recursive: true, force: true });
  }
}

function applyArguments(openBao: OpenBaoStub, suborgs: string | undefined): string[] {
  return [
    ...(suborgs === undefined ? [] : ["--suborgs", suborgs]),
    "--vault-address",
    openBao.address,
  ];
}

test("refuses a run with no suborg list, and sends nothing to OpenBao", async () => {
  await withApplyFixtures(async ({ stack, openBao }) => {
    const run = await runApply(stack, applyArguments(openBao, undefined), `${operatorToken}\n`);
    assert.notEqual(run.code, 0);
    assert.match(run.output, /suborg list/);
    assert.deepEqual(openBao.requests, []);
  });
}, 300_000);

test("refuses a suborg list that git does not track, and sends nothing to OpenBao", async () => {
  await withApplyFixtures(async ({ stack, openBao }) => {
    await writeFile(join(stack, "unlisted.tfvars"), "suborgs = [\"alpha-1\"]\n");
    const run = await runApply(stack, applyArguments(openBao, "unlisted.tfvars"), `${operatorToken}\n`);
    assert.notEqual(run.code, 0);
    assert.match(run.output, /not in git/);
    assert.deepEqual(openBao.requests, []);
  });
}, 300_000);

test("refuses an apply from a head that is not the head of main, and sends nothing to OpenBao", async () => {
  await withApplyFixtures(async ({ stack, openBao }) => {
    await git(stack, ["switch", "--quiet", "-c", "made-up-branch"]);
    await writeFile(join(stack, "scratch-note.txt"), "made up\n");
    await git(stack, ["add", "scratch-note.txt"]);
    await git(stack, ["commit", "--quiet", "--message", "chore: made-up change off main"]);
    const run = await runApply(stack, applyArguments(openBao, "kore-nonprod.tfvars"), `${operatorToken}\n`);
    assert.notEqual(run.code, 0);
    assert.match(run.output, /head of main/);
    assert.deepEqual(openBao.requests, []);
  });
}, 300_000);

test("refuses an operator token that is only in the environment, and sends nothing to OpenBao", async () => {
  await withApplyFixtures(async ({ stack, openBao }) => {
    const run = await runApply(stack, applyArguments(openBao, "kore-nonprod.tfvars"), "");
    assert.notEqual(run.code, 0);
    assert.match(run.output, /operator token/);
    assert.deepEqual(openBao.requests, []);
  });
}, 300_000);

test("refuses a suborg list outside the stack folder that differs from the head of main, and sends nothing to OpenBao", async () => {
  await withApplyFixtures(async ({ stack, openBao }) => {
    const root = join(stack, "../../../..");
    const outside = join(root, "outside.tfvars");
    await writeFile(outside, "suborgs = []\n");
    await git(root, ["add", "outside.tfvars"]);
    await git(root, ["commit", "--quiet", "--message", "chore: made-up list outside the stack"]);
    await git(root, ["push", "--quiet", "origin", "main"]);
    await writeFile(outside, 'suborgs = ["alpha-1"]\n');
    const run = await runApply(stack, applyArguments(openBao, "../../../../outside.tfvars"), `${operatorToken}\nyes\n`);
    assert.notEqual(run.code, 0);
    assert.match(run.output, /differs from the head of main/);
    assert.deepEqual(openBao.requests, []);
  });
}, 300_000);

