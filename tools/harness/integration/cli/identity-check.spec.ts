import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { compare } from "./identity-check-support.js";

function fileResult(path: string, language: string, reason?: string) {
  return {
    status: reason ? 1 : 0,
    stdout: `${JSON.stringify({ files: [{ path, result: reason ? "different" : "identical", language, reason }] })}\n`,
    stderr: "",
  };
}

test("proves a YAML comment removal from the commits even with no working copy of the file", (t) => {
  assert.deepEqual(
    compare(
      t,
      { "values.yml": "name: cat # note\n" },
      { "values.yml": "name: cat\n" },
    ),
    {
      status: 0,
      stdout:
        '{"files":[{"path":"values.yml","result":"identical","language":"yaml"}]}\n',
      stderr: "",
    },
  );
});

test("reports all changed values across YAML documents and JSON files", (t) => {
  const result = compare(
    t,
    {
      "config.json": '{"id":9007199254740992}',
      "values.yaml": "id: a\n---\nid: b\n",
    },
    {
      "config.json": '{"id":9007199254740993}',
      "values.yaml": "id: a\n---\nid: c\n",
    },
  );
  assert.deepEqual(result, {
    status: 1,
    stdout:
      '{"files":[{"path":"config.json","result":"different","language":"json","reason":"parsed values differ"},{"path":"values.yaml","result":"different","language":"yaml","reason":"parsed values differ"}]}\n',
    stderr: "",
  });
});

test("checks only the requested literal paths and their results set the exit code", (t) => {
  const result = compare(
    t,
    { "a[1].json": '{"n":1}', "a1.json": '{"n":1}', "script.sh": "true\n" },
    { "a[1].json": '{ "n": 1 }', "a1.json": '{"n":2}', "script.sh": "false\n" },
    ["a[1].json"],
  );
  assert.deepEqual(result, {
    status: 0,
    stdout:
      '{"files":[{"path":"a[1].json","result":"identical","language":"json"}]}\n',
    stderr: "",
  });
});

describe.each([
  ["ts", "typescript", "export const value: number = 1;"],
  ["mts", "typescript", "export const value: number = 1;"],
  ["cts", "typescript", "export const value: number = 1;"],
  ["tsx", "typescript", "export const value = <span>{1}</span>;"],
  ["js", "javascript", "export const value = 1;"],
  ["mjs", "javascript", "export const value = 1;"],
  ["cjs", "javascript", "exports.value = 1;"],
])("checks emitted code for .%s", (extension, language, source) => {
  test("proves an ordinary or legal comment removal", (t) => {
    const path = `sample.${extension}`;
    assert.deepEqual(
      compare(
        t,
        { [path]: `/*! note */\n${source} // note\n` },
        { [path]: source },
      ),
      {
        status: 0,
        stdout: `${JSON.stringify({ files: [{ path, result: "identical", language }] })}\n`,
        stderr: "",
      },
    );
  });

  test("rejects a one-character change to emitted code", (t) => {
    const path = `sample.${extension}`;
    assert.deepEqual(
      compare(t, { [path]: source }, { [path]: source.replace("1", "2") }),
      {
        status: 1,
        stdout: `${JSON.stringify({ files: [{ path, result: "different", language, reason: "esbuild output differs" }] })}\n`,
        stderr: "",
      },
    );
  });
});

test.for([
  ["argument list", "sample.ts", "typescript", "consume(1, /* note */ 2);"],
  ["array", "sample.js", "javascript", "export const xs = [/* note */ 1];"],
  [
    "object literal",
    "sample.ts",
    "typescript",
    "export const x = {/* note */ value: /* @__PURE__ */ effect()};",
  ],
  [
    "JSX",
    "sample.tsx",
    "typescript",
    "export const x = <span>{/* note */}{1}</span>;",
  ],
] as const)(
  "proves a comment removal inside %s",
  ([_position, path, language, source], t) => {
    assert.deepEqual(
      compare(
        t,
        { [path]: source },
        {
          [path]: source.replace("{/* note */}", "").replace("/* note */", ""),
        },
      ),
      {
        status: 0,
        stdout: `${JSON.stringify({ files: [{ path, result: "identical", language }] })}\n`,
        stderr: "",
      },
    );
  },
);

test.for([
  ["ts", "typescript", ": number"],
  ["js", "javascript", ""],
] as const)(
  "normalizes comment-induced parentheses in .%s without losing annotations",
  ([extension, language, type], t) => {
    const path = `sample.${extension}`;
    const before = `export const f = (e${type}) => ( // note\n e + 1 );\nexport const x = /* @__PURE__ */ effect();`;
    const after = `export const f = (e${type}) => e + 1;\nexport const x = /* @__PURE__ */ effect();`;
    for (const [source, reason] of [
      [after, undefined],
      [after.replace("+ 1", "+ 2"), "esbuild output differs"],
      [after.replace("/* @__PURE__ */ ", ""), "esbuild output differs"],
    ] as const) {
      assert.deepEqual(
        compare(t, { [path]: before }, { [path]: source }),
        fileResult(path, language, reason),
      );
    }
  },
);

test.for([
  ["unused pure call", "/* @__PURE__ */ effect();", "effect();"],
  [
    "used pure call",
    "export const x = [/* note */ /* @__PURE__ */ effect()];",
    "export const x = [effect()];",
  ],
  [
    "side-effect-free function",
    "/* @__NO_SIDE_EFFECTS__ */ export function f() {}",
    "export function f() {}",
  ],
  [
    "mangleable key",
    "export const x = /* @__KEY__ */ 'key';",
    "export const x = 'key';",
  ],
  [
    "comment-like string",
    "export const x = '/* a */';",
    "export const x = '/* b */';",
  ],
] as const)(
  "rejects removing an annotation or changing data: %s",
  ([_case, before, after], t) => {
    assert.deepEqual(
      compare(t, { "sample.js": before }, { "sample.js": after }),
      {
        status: 1,
        stdout:
          '{"files":[{"path":"sample.js","result":"different","language":"javascript","reason":"esbuild output differs"}]}\n',
        stderr: "",
      },
    );
  },
);

test("ignores JSON formatting and mapping order", (t) => {
  const result = compare(
    t,
    { "with space.json": '{"b":[2,3],"a":1}' },
    { "with space.json": '{\n  "a": 1,\n  "b": [2, 3]\n}\n' },
  );
  assert.deepEqual(result, {
    status: 0,
    stdout:
      '{"files":[{"path":"with space.json","result":"identical","language":"json"}]}\n',
    stderr: "",
  });
});

test("refuses to prove identity for an added file", (t) => {
  assert.deepEqual(compare(t, { "other.yaml": "{}" }, { "added.json": "{}" }), {
    status: 1,
    stdout:
      '{"files":[{"path":"added.json","result":"different","language":"json","reason":"not a content-only change to an existing regular file"}]}\n',
    stderr: "",
  });
});

test.for([true, false])(
  "compares template lines without a render (chart present: %s)",
  (withChart, t) => {
    const path = withChart ? "chart/templates/cm.yaml" : "templates/cm.yaml";
    const files = (body: string) =>
      withChart ? chart(body) : { [path]: body };
    const template =
      'name: {{ required "name required" .Values.name }}\ndata: |2\n  # embedded text\n';
    const before = files(`# note\n{{/* more\nnotes */}}\n${template}`);
    for (const [body, reason] of [
      [template, undefined],
      [
        template.replace('required"', 'requireD"'),
        "text outside comments differs",
      ],
      [
        template.replace("embedded text", "Embedded text"),
        "text outside comments differs",
      ],
    ] as const) {
      assert.deepEqual(
        compare(t, before, files(body)),
        fileResult(path, "helm", reason),
      );
    }
  },
);

const chart = (body: string) => ({
  "chart/Chart.yaml": "apiVersion: v2\nname: demo\nversion: 0.1.0\n",
  "chart/templates/cm.yaml": body,
});

test("proves a chart template comment removal from the rendered output", (t) => {
  const result = compare(
    t,
    chart(
      "{{- /* why */ -}}\n# note\napiVersion: v1\nkind: ConfigMap\nmetadata:\n  name: demo\n",
    ),
    chart("apiVersion: v1\nkind: ConfigMap\nmetadata:\n  name: demo\n"),
  );
  assert.deepEqual(result, fileResult("chart/templates/cm.yaml", "helm"));
});

test.for(["yaml", "yml", "json"])(
  "compares embedded ConfigMap .%s as parsed values without ignoring checksums",
  (extension, t) => {
    const path = "chart/templates/cm.yaml";
    const dataPath = `files/settings.${extension}`;
    const object = `apiVersion: v1\nkind: ConfigMap\nmetadata:\n  name: demo\ndata:\n  settings.${extension}: |\n    {{ .Files.Get ${JSON.stringify(dataPath)} | nindent 4 }}`;
    const checksum = `\n  annotations:\n    checksum/bundle: {{ .Files.Get ${JSON.stringify(dataPath)} | sha256sum | quote }}`;
    const source = (data: string, hash: boolean, note: string) => ({
      ...chart(
        `# ${note}\n${hash ? object.replace("\ndata:", `${checksum}\ndata:`) : object}`,
      ),
      [`chart/${dataPath}`]: data,
    });
    const before =
      extension === "json" ? '{ "key": "a" }' : "# note\nkey: a\n---\nkey: a\n";
    const after =
      extension === "json" ? '{"key":"a"}' : "key: a\n---\nkey: a\n";
    for (const [data, hash, reason] of [
      [after, false, undefined],
      [
        after.replace(/a(?="|\n$)/u, "b"),
        false,
        "rendered chart values differ",
      ],
      [after, true, "rendered chart values differ"],
    ] as const) {
      assert.deepEqual(
        compare(
          t,
          source(before, hash, "before"),
          source(data, hash, "after"),
          [path],
        ),
        fileResult(path, "helm", reason),
      );
    }
  },
);

test("reports a chart whose rendered output changes", (t) => {
  const configMap = (name: string) =>
    chart(`apiVersion: v1\nkind: ConfigMap\nmetadata:\n  name: ${name}\n`);
  assert.deepEqual(
    compare(t, configMap("demo"), configMap("other")),
    fileResult(
      "chart/templates/cm.yaml",
      "helm",
      "rendered chart values differ",
    ),
  );
});
