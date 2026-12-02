import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";

const script = new URL("../strip-comments.mjs", import.meta.url);

const fixtures = [
  [
    "code.ts",
    'const a = "// not a comment";\n\n/** doc */\nexport const h=1; // trailing\n',
    'const a = "// not a comment";\n\nexport const h = 1;\n',
  ],
  [
    "code.tsx",
    "const a = `// ${1} /* not a comment */`;\n/* block */\nconst f = 1; // trailing\n",
    "const a = `// ${1} /* not a comment */`;\nconst f = 1;\n",
  ],
  [
    "code.mjs",
    "#!/usr/bin/env node\n/** doc */\nconst i = `${1 /* inside template */}`;\n",
    "#!/usr/bin/env node\nconst i = `${1}`;\n",
  ],
  [
    "code.kt",
    '/* block\n * doc */\nval a = "// not a comment"\n',
    'val a = "// not a comment"\n',
  ],
  [
    "pre-commit",
    "#!/usr/bin/env sh\n# leading\ncat <<EOF\n# a heredoc line\nEOF\necho ok # trailing\n",
    "#!/usr/bin/env sh\ncat <<EOF\n# a heredoc line\nEOF\necho ok \n",
  ],
  [
    "code.tf",
    "// slashes\na = <<EOT\n# a heredoc line\nEOT\n",
    "a = <<EOT\n# a heredoc line\nEOT\n",
  ],
  [
    "values.yaml",
    '# whole line\nkey: "a # b"\nscript: |\n  # not a comment\n  echo hi\nlist:\n  # inside a mapping\n  - a\n',
    'key: "a # b"\nscript: |\n  # not a comment\n  echo hi\nlist:\n  - a\n',
  ],
  [
    "code.json",
    '{\n  // line\n  "a":"# b", "c":"// d", "e":"/* f */"\n}\n',
    '{\n  "a": "# b",\n  "c": "// d",\n  "e": "/* f */"\n}\n',
  ],
  [".manifest", '{"a": 1 /* block */}\n', '{"a": 1 }\n'],
  [
    "Dockerfile",
    "# syntax=docker/dockerfile:1\r\n# syntax notes\r\n  # other comment\r\nFROM scratch\r\n",
    "# syntax=docker/dockerfile:1\r\nFROM scratch\r\n",
  ],
  [
    "templates/organization-composition.yaml",
    '{{- if index $features "platform-portal" }}\n    # With platform-portal on, the Organization owns the realm\n    - step: compose-keycloak-realm\n      input:\n        inline:\n          template: |\n            ---\n            spec:\n              # Hardened explicitly\n              registrationAllowed: false\n            {{/* embedded template text */}}\n          # outside the scalar\n{{/* Helm comment */}}\n{{- end }}\n',
    '{{- if index $features "platform-portal" }}\n    - step: compose-keycloak-realm\n      input:\n        inline:\n          template: |\n            ---\n            spec:\n              # Hardened explicitly\n              registrationAllowed: false\n            {{/* embedded template text */}}\n{{- end }}\n',
  ],
  [
    "service.conf.j2",
    '  {# Jinja comment #}\n# rendered content\nname: "{# data #}"',
    '# rendered content\nname: "{# data #}"',
  ],
  [".npmrc", "# one\n; two\nkey=a;b\nkey=#c", "key=a;b\nkey=#c"],
  [
    "organization.tpl",
    "{{/*\nmultiline note\n*/}}\nname: retained\n",
    "name: retained\n",
  ],
  ["inline.tpl", "{{/* note */}}name: retained\n", "name: retained\n"],
  ["no-eol.tf", "a = 1\n\n# end", "a = 1\n\n"],
  ["README.md", "<!-- outside scope -->\n", "<!-- outside scope -->\n"],
];

test("strips rule fixtures without removing directives, data or existing blank lines", () => {
  mkdirSync(".kore", { recursive: true });
  const root = mkdtempSync(".kore/strip-comments-test-");
  try {
    const files = fixtures.map(([path, source]) => {
      const file = join(root, path);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, source);
      return file;
    });
    const result = spawnSync(process.execPath, [script.pathname, ...files], {
      encoding: "utf8",
    });
    assert.equal(result.status, 0, result.stderr);
    for (const [path, , expected] of fixtures) {
      assert.equal(readFileSync(join(root, path), "utf8"), expected, path);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
