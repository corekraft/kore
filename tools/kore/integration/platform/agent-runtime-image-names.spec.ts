import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { chart, named, records, root } from "./image-policy-render-support.js";

const rule = "kore-app-agent-runtime";
const localValues = join(root, "infra/environments/local/values");
const commonValues = join(
  root,
  "infra/environments/common/values/agent-runtime.yaml",
);
const setupJob = join(
  root,
  "infra/charts/platform-substrate/templates/agent-runtime-setup-job.yaml",
);

const ruleGlob = (): string => {
  const rendered = execFileSync(
    "helm",
    [
      "template",
      "kore-image-policy",
      chart,
      "-f",
      join(localValues, "image-policy.yaml"),
      "--set-string",
      "platform.registry.address=registry.example:5000",
      "--set",
      "features.local-app-admission=true",
      "--set",
      "features.agent-runtime-service=true",
      ...records([]),
    ],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );
  const policy = named(rendered, rule);
  assert.ok(policy, `${rule} renders`);
  const glob = /- glob: "([^"]+)"/.exec(policy)?.[1];
  assert.ok(glob, `${rule} names a glob`);
  return glob;
};

const matches = (glob: string, image: string): boolean =>
  new RegExp(
    `^${glob
      .split("**")
      .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
      .join(".*")}$`,
  ).test(image);

const repositoryOf = (reference: string): string =>
  reference.split("@")[0]!.replace(/:[^/:]*$/, "");

const agentRuntimeImages = /ghcr\.io\/corekraft\/agent-runtime\/[^\s"',]+/g;

test("the repository of the common agent-runtime values matches the glob of the rule", async () => {
  const text = await readFile(commonValues, "utf8");
  const repository = /repository:\s*(\S+)/.exec(text)?.[1];
  assert.ok(repository, "the common values name a repository");
  assert.ok(matches(ruleGlob(), repositoryOf(repository)), repository);
});

test("the setup job's default repository matches the glob of the rule", async () => {
  const text = await readFile(setupJob, "utf8");
  const repository = /\$repository := "([^"]+)"/.exec(text)?.[1];
  assert.ok(repository, "the setup job names a default repository");
  assert.ok(matches(ruleGlob(), repositoryOf(repository)), repository);
});

test("every agent-runtime image in the local values matches the glob of the rule", async () => {
  const glob = ruleGlob();
  for (const file of await readdir(localValues)) {
    const text = await readFile(join(localValues, file), "utf8");
    for (const image of text.match(agentRuntimeImages) ?? []) {
      assert.ok(matches(glob, repositoryOf(image)), `${file}: ${image}`);
    }
  }
});
