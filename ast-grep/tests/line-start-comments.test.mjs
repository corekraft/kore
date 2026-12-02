import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";

const rule = new URL("../rules/line-start-comments.mjs", import.meta.url);
const { scanLineStartComments } = existsSync(rule)
  ? await import(rule.href)
  : { scanLineStartComments: () => undefined };

const helm =
  "infra/charts/platform-apis/templates/organization-composition.yaml";

test("finds Helm comments but preserves the embedded organization template", () => {
  const source = [
    '{{- if index $features "platform-portal" }}',
    "    # With platform-portal on, the Organization owns the realm",
    "    - step: compose-keycloak-realm",
    "      input:",
    "        inline:",
    "          template: |",
    "            ---",
    "            spec:",
    "              # Hardened explicitly",
    "              registrationAllowed: false",
    "            {{/* embedded template text */}}",
    "          # outside the scalar",
    "{{/* Helm comment */}}",
    "  {{- /* trimmed Helm comment */}}",
    'name: "# data"',
    "name: value # trailing text is not checked",
    "{{- end }}",
  ].join("\n");
  assert.deepEqual(scanLineStartComments(helm, source), {
    language: "Helm",
    lines: [2, 12, 13, 14],
  });
});

test("ends a scalar at the first dedent and honors explicit indentation", () => {
  const source = [
    "items:",
    "  - text: >-2 # scalar header",
    "",
    "      # scalar text",
    "    # dedented comment",
    "  - |2+",
    "    # sequence scalar text",
    "  # dedented sequence comment",
    "text: |",
    "    first line sets the indentation",
    "  # below the implicit indentation",
  ].join("\r\n");
  assert.deepEqual(scanLineStartComments(helm, source), {
    language: "Helm",
    lines: [5, 8, 11],
  });
});

test("does not start a scalar from a marker in trailing text", () => {
  const source = 'name: "value" # pseudo header: |\n  # still a comment';
  assert.deepEqual(scanLineStartComments(helm, source), {
    language: "Helm",
    lines: [2],
  });
});

test("recognizes standalone Helm templates and reports coverage without matches", () => {
  for (const path of ["a.tpl", "nested/a.gotmpl", "templates/NOTES.txt"]) {
    assert.deepEqual(
      scanLineStartComments(path, 'name: "# data"'),
      {
        language: "Helm",
        lines: [],
      },
      path,
    );
  }
});

test("finds only line-start hash comments in each hash-rule file family", () => {
  const fixtures = [
    ["nested/Dockerfile.dev", "Dockerfile"],
    ["nested/policy.rego", "Rego"],
    ["nested/service.conf", "Conf"],
    ["nested/.gitignore", "Ignore"],
    ["nested/.prettierignore", "Ignore"],
    ["nested/.dockerignore", "Ignore"],
    ["nested/Dockerfile.dockerignore", "Ignore"],
    ["nested/.helmignore", "Ignore"],
    ["nested/.trufflehog-exclude-tree", "Ignore"],
  ];
  for (const [path, language] of fixtures) {
    assert.deepEqual(
      scanLineStartComments(
        path,
        '  # comment\nkey = "# data"\nkey # trailing',
      ),
      {
        language,
        lines: [1],
      },
      path,
    );
  }
});

test("preserves Dockerfile syntax directives but not other hash comments", () => {
  const source =
    "# syntax=docker/dockerfile:1\n# syntax notes\n  # other comment\nFROM scratch";
  assert.deepEqual(scanLineStartComments("Dockerfile", source), {
    language: "Dockerfile",
    lines: [2, 3],
  });
});

test("treats Jinja output as data even under a templates directory", () => {
  const source =
    '  {# Jinja comment #}\n# rendered content\nname: "{# data #}"';
  assert.deepEqual(
    scanLineStartComments("roles/app/templates/service.conf.j2", source),
    {
      language: "Jinja",
      lines: [1],
    },
  );
});

test("leaves Markdown and ast-grep languages outside the line-start scope", () => {
  for (const path of [
    "templates/README.md",
    "values.yaml",
    "config.json",
    "main.ts",
    "script.sh",
  ]) {
    assert.equal(scanLineStartComments(path, "# text"), undefined, path);
  }
});

test("finds hash comments in TOML and gitattributes configuration", () => {
  for (const [path, language] of [
    ["tools/x/osv-scanner.toml", "Toml"],
    [".mise.toml", "Toml"],
    ["nested/.gitattributes", "Gitattributes"],
  ]) {
    assert.deepEqual(
      scanLineStartComments(path, '  # comment\nkey = "# data"\n; not here'),
      { language, lines: [1] },
      path,
    );
  }
});

test("finds hash and semicolon comments in npmrc and ansible.cfg", () => {
  for (const [path, language] of [
    ["tools/kore/.npmrc", "Npmrc"],
    ["infra/hosts/vps/ansible.cfg", "AnsibleCfg"],
  ]) {
    assert.deepEqual(
      scanLineStartComments(path, "# one\n; two\nkey=a;b\nkey=#c"),
      { language, lines: [1, 2] },
      path,
    );
  }
});

test("finds slash comments in the apt 20auto-upgrades file only", () => {
  assert.deepEqual(
    scanLineStartComments(
      "infra/hosts/vps/roles/base/files/20auto-upgrades",
      '// one\n  // two\nAPT::Periodic::Update "1"; // trailing\n# not apt',
    ),
    { language: "AptConf", lines: [1, 2] },
  );
});
