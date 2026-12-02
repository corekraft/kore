import assert from "node:assert/strict";
import { test } from "vitest";
import { compare } from "./identity-check-support.js";

const remainingLanguages = [
  ...["build.kt", "build.kts"].map(
    (path) =>
      [
        path,
        "kotlin",
        'val n = "café" /* note */\n',
        'val n = "café"\n',
        'val n = "cafe"\n',
      ] as const,
  ),
  [
    "script.sh",
    "bash",
    "#!/bin/sh\n# note\ncat <<EOF\n# data\nEOF\n",
    "#!/bin/sh\ncat <<EOF\n# data\nEOF\n",
    "#!/bin/sh\ncat <<EOF\n# date\nEOF\n",
  ],
  ...[
    "tools/kore/.husky/pre-commit",
    "infra/hosts/vps/roles/demo/files/setup",
  ].map(
    (path) =>
      [
        path,
        "bash",
        "#!/bin/sh\ntrue # note\n",
        "#!/bin/sh\ntrue\n",
        "#!/bin/zsh\ntrue\n",
      ] as const,
  ),
  ...["main.tf", "config.hcl"].map(
    (path) =>
      [
        path,
        "hcl",
        'x = "# a" # note\n',
        'x = "# a"\n',
        'x = "# b"\n',
      ] as const,
  ),
  [
    "Dockerfile.test",
    "dockerfile",
    "# syntax=docker/dockerfile:1\n# note\nFROM scratch\n",
    "# syntax=docker/dockerfile:1\nFROM scratch\n",
    "# syntax=docker/dockerfile:2\nFROM scratch\n",
  ],
  ["templates/app.conf", "conf", " # note\na\n", "a\n", "b\n"],
  ...[
    ".gitignore",
    ".prettierignore",
    ".dockerignore",
    ".helmignore",
    ".trufflehog-exclude.yml",
  ].map(
    (path) =>
      [path, "ignore", "# note\nfile.a\n", "file.a\n", "file.b\n"] as const,
  ),
  ["templates/app.j2", "jinja", "{# note #}\n# data\n", "# data\n", "# date\n"],
  [
    "policy.rego",
    "rego",
    "package app\n# note\nn := 1\n",
    "package app\nn := 1\n",
    "package app\nn := 2\n",
  ],
  ...["composition.gotmpl", "part.tpl"].map(
    (path) =>
      [
        path,
        "template",
        "# note\n{{- /* note */ -}}\nbody: |\n  # data\n",
        "body: |\n  # data\n",
        "body: |\n  # date\n",
      ] as const,
  ),
] as const;

const orderedFixtures = remainingLanguages.toSorted(([a], [b]) =>
  a > b ? 1 : -1,
);
const commentedFiles = Object.fromEntries(
  orderedFixtures.map(([path, , source]) => [path, source]),
);

test("proves comment removal for the remaining comparer languages", (t) => {
  const strippedFiles = Object.fromEntries(
    orderedFixtures.map(([path, , , source]) => [path, source]),
  );
  const files = orderedFixtures.map(([path, language]) => ({
    path,
    result: "identical",
    language,
  }));
  assert.deepEqual(compare(t, commentedFiles, strippedFiles), {
    status: 0,
    stdout: `${JSON.stringify({ files })}\n`,
    stderr: "",
  });
});

const syntaxDifference = "syntax trees differ";
const differenceReason: Partial<Record<string, string>> = {
  bash: syntaxDifference,
  hcl: syntaxDifference,
  kotlin: syntaxDifference,
  rego: "parsed Rego differs",
};

test("rejects one-character changes for the remaining comparer languages", (t) => {
  const changedFiles = Object.fromEntries(
    orderedFixtures.map(([path, , , , source]) => [path, source]),
  );
  const files = orderedFixtures.map(([path, language]) => ({
    path,
    result: "different",
    language,
    reason: differenceReason[language] ?? "text outside comments differs",
  }));
  assert.deepEqual(compare(t, commentedFiles, changedFiles), {
    status: 1,
    stdout: `${JSON.stringify({ files })}\n`,
    stderr: "",
  });
});
