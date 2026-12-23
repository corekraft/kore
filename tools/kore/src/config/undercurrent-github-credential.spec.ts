import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { findRoot, parseRecord } from "./index.js";

const ALLOWED_SECRETS: readonly string[] = [];

const FIX =
  "The Undercurrent app holds no GitHub token (https://github.com/corekraft/kore/issues/5181): the publisher job holds it.";

const CREDENTIALS = [
  /(?<![A-Z0-9])(?:GH|GITHUB)(?:_[A-Z0-9]+)*?_(?:TOKEN|PAT|KEY|SECRET|PASSWORD|CREDENTIALS?)(?![A-Z0-9])/u,
  /github[-_.]?(?:app[-_.]?)?(?:token|pat(?![a-z_])|private[-_.]?key|client[-_.]?secret|secret|credential|password)/iu,
  new RegExp(["gh[pousr]", "_[A-Za-z0-9]{8,}"].join(""), "u"),
  new RegExp(["github", "_pat_[A-Za-z0-9_]{8,}"].join(""), "u"),
  new RegExp(["-----BEGIN [A-Z ]*", "PRIVATE KEY"].join(""), "u"),
];

const NOT_DECLARED =
  /(?:^|\/)(?:node_modules|build|dist|coverage|\.gradle|\.kotlin|tests?|docs|fixtures)\/|\.test\.|\.(?:md|jar|png)$|package-lock\.json$/u;

const STRUCTURED = /\.(?:json|ya?ml)$/u;

const SERVICE_RECORD = /(?:^|\/)services\/undercurrent\.(?:json|yaml)$/u;

async function declaredFiles(): Promise<Map<string, string>> {
  const root = await findRoot();
  const listed = async (folder: string) =>
    (
      await readdir(join(root, folder), {
        recursive: true,
        withFileTypes: true,
      })
    )
      .filter((entry) => entry.isFile())
      .map((entry) => relative(root, join(entry.parentPath, entry.name)));
  const paths = [
    ...(await listed("apps/undercurrent")),
    ...(await listed("infra")).filter(
      (path) =>
        path.includes("undercurrent") && !path.startsWith("infra/plans/"),
    ),
  ].filter((path) => !NOT_DECLARED.test(path));
  return new Map(
    await Promise.all(
      paths.map(
        async (path) =>
          [path, await readFile(join(root, path), "utf8")] as const,
      ),
    ),
  );
}

function keyPaths(node: unknown, prefix: string): string[] {
  if (Array.isArray(node)) {
    return node.flatMap((each) => keyPaths(each, prefix));
  }
  if (typeof node !== "object" || node === null) {
    return [prefix];
  }
  return Object.entries(node).flatMap(([key, value]) =>
    keyPaths(value, prefix === "" ? key : `${prefix}.${key}`),
  );
}

async function namedCredentials(path: string, text: string): Promise<string[]> {
  const searched = STRUCTURED.test(path)
    ? [text, ...keyPaths(await parseRecord(path, text), "")].join("\n")
    : text;
  return CREDENTIALS.flatMap((shape) => {
    const found = shape.exec(searched);
    return found === null
      ? []
      : [
          `${path} holds "${found[0].slice(0, 24)}". ${FIX} Remove it from this file.`,
        ];
  });
}

interface ServiceSpec {
  secrets?: string[];
  envSecrets?: { env: string; key: string }[];
}

async function fedSecrets(path: string, text: string): Promise<string[]> {
  const { spec } = (await parseRecord(path, text)) as { spec: ServiceSpec };
  return [
    ...(spec.secrets ?? []),
    ...(spec.envSecrets ?? []).map((secret) => secret.env),
  ]
    .filter((name) => !ALLOWED_SECRETS.includes(name))
    .map(
      (name) =>
        `${path} feeds the app the secret ${name}. ${FIX} Remove the secret, or, if it holds no GitHub credential, add ${name} to ALLOWED_SECRETS in this spec.`,
    );
}

describe("the GitHub credentials of the Undercurrent app", () => {
  it("are absent from the app and from each infra file of the app", async () => {
    const files = await declaredFiles();

    expect([...files.keys()]).toEqual(
      expect.arrayContaining([
        "apps/undercurrent/bff/src/main/resources/application.yaml",
        "apps/undercurrent/frontend/Dockerfile",
        "infra/services/undercurrent.yaml",
        "infra/environments/nonprod/flags/undercurrent.json",
      ]),
    );
    const named = await Promise.all(
      [...files].map(([path, text]) => namedCredentials(path, text)),
    );
    expect(named.flat()).toEqual([]);
  });

  it("cannot arrive as a secret, since no Service record feeds the app one", async () => {
    const records = [...(await declaredFiles())].filter(([path]) =>
      SERVICE_RECORD.test(path),
    );

    expect(records.map(([path]) => path).sort()).toEqual(
      expect.arrayContaining([
        "infra/environments/vps/services/undercurrent.json",
        "infra/services/undercurrent.yaml",
      ]),
    );
    const fed = await Promise.all(
      records.map(([path, text]) => fedSecrets(path, text)),
    );
    expect(fed.flat()).toEqual([]);
  });
});

describe("an added GitHub credential", () => {
  it.each([
    ["an environment read", 'val token = System.getenv("GITHUB_TOKEN")'],
    ["an image variable", "ENV GH_TOKEN=$TOKEN"],
    ["a frontend variable", "import.meta.env.VITE_GITHUB_TOKEN"],
    ["an app key variable", "GITHUB_APP_PRIVATE_KEY_FILE: /run/key"],
    ["a configuration key", "githubToken: ${TOKEN}"],
    ["a property", "github.client-secret=${VALUE}"],
    ["a classic token", ["ghp", "x".repeat(36)].join("_")],
    ["a fine-grained token", ["github", "pat", "x".repeat(22)].join("_")],
    ["a private key", ["-----BEGIN RSA", "PRIVATE KEY-----"].join(" ")],
  ])("is found as %s", async (_case, text) => {
    expect(await namedCredentials("added.txt", text)).not.toEqual([]);
  });

  it.each([
    ["a nested token key", "application.yaml", "github:\n  token: ${X}\n"],
    [
      "a nested app key",
      "application.yaml",
      "kore:\n  github:\n    app:\n      private-key: ${X}\n",
    ],
    ["a nested JSON key", "flags.json", '{"github":{"client":{"secret":"x"}}}'],
  ])("is found as %s", async (_case, path, text) => {
    expect(await namedCredentials(path, text)).not.toEqual([]);
  });

  it.each([
    [{ secrets: ["github"] }, "github"],
    [
      { envSecrets: [{ env: "SCM_TOKEN", key: "platform/undercurrent/scm" }] },
      "SCM_TOKEN",
    ],
  ])("is found when a Service record holds %j", async (spec, name) => {
    const found = await fedSecrets(
      "infra/services/undercurrent.yaml",
      JSON.stringify({ spec }),
    );

    expect(found).toEqual([expect.stringContaining(`the secret ${name}.`)]);
  });
});
