import { describe, expect, it } from "vitest";
import { ProofError } from "./error.js";
import {
  parseDocument,
  type MapNode,
  type ScalarNode,
  type SeqNode,
  type YamlNode,
} from "./yaml-tree.js";

function mapOf(node: YamlNode): MapNode {
  if (node.kind !== "map") {
    throw new Error(`expected a mapping, got ${node.kind}`);
  }
  return node;
}

function seqOf(node: YamlNode): SeqNode {
  if (node.kind !== "seq") {
    throw new Error(`expected a sequence, got ${node.kind}`);
  }
  return node;
}

function entry(node: YamlNode, key: string): YamlNode {
  const found = mapOf(node).entries.find((candidate) => candidate.key === key);
  if (found === undefined) {
    throw new Error(`no key ${key}`);
  }
  return found.value;
}

function scalarOf(node: YamlNode): ScalarNode {
  if (node.kind !== "scalar") {
    throw new Error(`expected a scalar, got ${node.kind}`);
  }
  return node;
}

describe("parseDocument: scalars and their spans", () => {
  it("reads a mapping of scalars, and gives each scalar a span that covers exactly its own text", () => {
    const text = "name: web\nreplicas: 3\n";
    const root = parseDocument(text);

    for (const key of ["name", "replicas"]) {
      const node = scalarOf(entry(root, key));
      expect(text.slice(node.span.start, node.span.end)).toBe(node.raw);
    }
    expect(scalarOf(entry(root, "name")).raw).toBe("web");
    expect(scalarOf(entry(root, "replicas")).raw).toBe("3");
  });

  it("ends a plain scalar before a trailing comment", () => {
    const text = "image: nginx:1.27 # pinned\n";

    expect(scalarOf(entry(parseDocument(text), "image")).raw).toBe(
      "nginx:1.27",
    );
  });

  it("reads a plain scalar that continues on a more indented line as one scalar", () => {
    const text = "description: first part\n  second part\nnext: x\n";
    const root = parseDocument(text);

    expect(scalarOf(entry(root, "description")).raw).toBe(
      "first part\n  second part",
    );
    expect(scalarOf(entry(root, "next")).raw).toBe("x");
  });

  it("gives a key with no value an empty scalar", () => {
    const node = scalarOf(entry(parseDocument("empty:\nnext: x\n"), "empty"));

    expect(node.raw).toBe("");
    expect(node.span.start).toBe(node.span.end);
  });
});

describe("parseDocument: mappings and sequences", () => {
  it("reads nested mappings, and a sequence of compact mappings under a key", () => {
    const text = [
      "spec:",
      "  containers:",
      "  - name: api",
      "    image: a",
      "  - name: worker",
      "    image: b",
      "",
    ].join("\n");
    const containers = seqOf(
      entry(entry(parseDocument(text), "spec"), "containers"),
    );

    expect(containers.items).toHaveLength(2);
    expect(scalarOf(entry(containers.items[1]!, "name")).raw).toBe("worker");
    expect(scalarOf(entry(containers.items[0]!, "image")).raw).toBe("a");
  });

  it("reads a sequence at the same indentation as its key, as Kubernetes manifests write it", () => {
    const text = "args:\n- one\n- two\nafter: x\n";
    const root = parseDocument(text);

    expect(seqOf(entry(root, "args")).items).toHaveLength(2);
    expect(scalarOf(entry(root, "after")).raw).toBe("x");
  });

  it("reads a sequence nested in a sequence", () => {
    const root = seqOf(parseDocument("- - a\n  - b\n- c\n"));

    expect(root.items).toHaveLength(2);
    expect(seqOf(root.items[0]!).items).toHaveLength(2);
  });
});

describe("parseDocument: flow collections and block scalars", () => {
  it("reads a flow sequence that spans lines, as one sequence of its items", () => {
    const text = "required:\n  [serviceClass,\n   storageSize]\nnext: x\n";
    const root = parseDocument(text);

    expect(
      seqOf(entry(root, "required")).items.map((item) => scalarOf(item).raw),
    ).toEqual(["serviceClass", "storageSize"]);
    expect(scalarOf(entry(root, "next")).raw).toBe("x");
  });

  it("reads a flow mapping whose values include a flow sequence", () => {
    const root = mapOf(
      parseDocument("props: { type: string, enum: [development, standard] }\n"),
    );
    const props = entry(root, "props");

    expect(scalarOf(entry(props, "type")).raw).toBe("string");
    expect(
      seqOf(entry(props, "enum")).items.map((item) => scalarOf(item).raw),
    ).toEqual(["development", "standard"]);
  });

  it("reads empty flow collections as empty collections", () => {
    const root = parseDocument("a: {}\nb: []\n");

    expect(mapOf(entry(root, "a")).entries).toEqual([]);
    expect(seqOf(entry(root, "b")).items).toEqual([]);
  });

  it("keeps a block scalar's content, comment-like lines included, as one scalar", () => {
    const text = "data: |\n  one\n  # not a comment\n  two\nnext: x\n";
    const root = parseDocument(text);

    expect(scalarOf(entry(root, "data")).raw).toBe(
      "|\n  one\n  # not a comment\n  two",
    );
    expect(scalarOf(entry(root, "next")).raw).toBe("x");
  });

  it("reads a double-quoted scalar with an escaped quote, and one that spans two lines", () => {
    const root = parseDocument('a: "x \\"y\\""\nb: "one\n  two"\n');

    expect(scalarOf(entry(root, "a")).raw).toBe('"x \\"y\\""');
    expect(scalarOf(entry(root, "b")).raw).toBe('"one\n  two"');
  });
});

describe("parseDocument: comments and the document marker", () => {
  it("skips the leading document marker and comment lines", () => {
    const root = parseDocument(
      "---\n# Source: app/templates/config.yaml\nkind: ConfigMap\n",
    );

    expect(scalarOf(entry(root, "kind")).raw).toBe("ConfigMap");
  });

  it("reads a document with no content as an empty scalar", () => {
    const root = scalarOf(parseDocument("# nothing rendered\n"));

    expect(root.raw).toBe("");
  });
});

describe("parseDocument: refuses YAML it does not read, naming the line and never the value", () => {
  it.each([
    ["an anchor", "a: &anchor 1\n", /line 1 uses an anchor/],
    ["an alias", "a: *anchor\n", /line 1 uses an alias/],
    ["a tag", "a: !!str 1\n", /line 1 uses a tag/],
    ["a repeated key", "a: 1\nb: 2\na: 3\n", /line 3 repeats a key/],
    ["a complex key", "? a\n: 1\n", /line 1 uses a complex key/],
    [
      "an unclosed flow sequence",
      "a: [x, y\n",
      /line 1 has a flow collection with no closing bracket/,
    ],
    [
      "an unclosed quoted scalar",
      'a: "open\nb: 1\n',
      /line 1 has a quoted scalar with no closing quote/,
    ],
    [
      "a second document",
      "a: 1\n---\nb: 2\n",
      /line 2 has a document marker inside one object/,
    ],
  ])("refuses %s with a ProofError that names the line", (_, text, message) => {
    const error = thrownBy(() => parseDocument(text));

    expect(error).toBeInstanceOf(ProofError);
    expect((error as Error).message).toMatch(message);
  });

  it("does not echo the text it refuses, so a secret in it never reaches the output", () => {
    const error = thrownBy(() => parseDocument("a: &hunter2 1\n"));

    expect((error as Error).message).not.toMatch(/hunter2/);
  });
});

function thrownBy(run: () => unknown): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  return undefined;
}
