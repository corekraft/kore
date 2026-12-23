import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { findRoot, parseRecord } from "./index.js";

const ALLOWED_SECRETS: readonly string[] = [];

const FIX =
  'The Undercurrent app holds no GitHub token, a criterion of "show every lane\'s goal, blockers and open asks in the app as an owner monitor" (https://github.com/corekraft/kore/issues/5181): the publisher job holds it.';

const CREDENTIALS = [
  {
    kind: "a GitHub credential variable",
    shape:
      /(?<![A-Z0-9])(?:GH|GITHUB)(?:_[A-Z0-9]+)*?_(?:TOKEN|PAT|KEY|SECRET|PASSWORD|CREDENTIALS?)(?![A-Z0-9])/u,
  },
  {
    kind: "a GitHub credential key",
    shape:
      /github[-_.]?(?:app[-_.]?)?(?:token|pat(?![a-z_])|private[-_.]?key|client[-_.]?secret|secret|credential|password)/iu,
  },
  {
    kind: "a GitHub token",
    shape: new RegExp(["gh[pousr]", "_[A-Za-z0-9]{8,}"].join(""), "u"),
  },
  {
    kind: "a fine-grained GitHub token",
    shape: new RegExp(["github", "_pat_[A-Za-z0-9_]{8,}"].join(""), "u"),
  },
  {
    kind: "a private key",
    shape: new RegExp(["-----BEGIN [A-Z ]*", "PRIVATE KEY"].join(""), "u"),
  },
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

async function parsedQuietly(
  path: string,
  text: string,
  parse = parseRecord,
): Promise<unknown> {
  return parse(path, text).catch((error: Error) => {
    if (!error.message.startsWith(`${path}: a registration must be valid`)) {
      throw error;
    }
    throw new Error(
      `${path} is not valid YAML or JSON, so it cannot be searched. Repair the file, then run the test again.`,
    );
  });
}

async function namedCredentials(path: string, text: string): Promise<string[]> {
  const keys = STRUCTURED.test(path)
    ? keyPaths(await parsedQuietly(path, text), "").join("\n")
    : "";
  return CREDENTIALS.flatMap(({ kind, shape }) => {
    const line = text.split("\n").findIndex((each) => shape.test(each)) + 1;
    if (line === 0 && !shape.test(keys)) {
      return [];
    }
    const at = line === 0 ? "in its nested keys" : `line ${line}`;
    return [`${path} ${at} holds ${kind}. ${FIX} Remove it from this file.`];
  });
}

interface ServiceSpec {
  secrets?: string[];
  envSecrets?: { env: string; key: string }[];
}

async function fedSecrets(path: string, text: string): Promise<string[]> {
  const { spec } = (await parsedQuietly(path, text)) as { spec: ServiceSpec };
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

describe("a failure of the credential test", () => {
  it.each([
    ["a classic token", ["ghp", "Zq7".repeat(12)].join("_")],
    ["a fine-grained token", ["github", "pat", "Zq7".repeat(8)].join("_")],
    ["a private key", ["-----BEGIN RSA", "PRIVATE KEY-----"].join(" ")],
  ])(
    "is found as %s, and the finding does not print it",
    async (_case, value) => {
      const found = await namedCredentials(
        "added.txt",
        `first\nkey=${value}\n`,
      );

      expect(found).toEqual([
        expect.stringMatching(/^added\.txt line 2 holds /u),
      ]);
      expect(found.join()).not.toContain(value.slice(0, 8));
    },
  );

  it("is reported without the text of a config file that does not parse", async () => {
    const value = ["ghp", "Zq7".repeat(12)].join("_");

    await expect(
      namedCredentials("broken.yaml", `token: ${value}: [\n`),
    ).rejects.toThrow(/^broken\.yaml is not valid YAML or JSON/u);
  });

  it("is reported without the text of a Service record that does not parse", async () => {
    const value = ["ghp", "Zq7".repeat(12)].join("_");

    const failure = await fedSecrets(
      "infra/services/undercurrent.yaml",
      `spec: ${value}: [\n`,
    ).catch((error: unknown) => String(error));

    expect(failure).toContain("undercurrent.yaml is not valid YAML or JSON");
    expect(failure).not.toContain(value.slice(0, 8));
  });

  it("keeps the cause of a failure that is not a parse error", async () => {
    const cause = "Cannot read a Service record: run npm ci in tools/kore.";

    await expect(
      parsedQuietly("infra/services/undercurrent.yaml", "spec: {}", () =>
        Promise.reject(new Error(cause)),
      ),
    ).rejects.toThrow(cause);
  });
});
