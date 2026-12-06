import { describe, expect, it } from "vitest";
import {
  compareFields,
  EVERY,
  fieldDiff,
  maskSpans,
  scalarSpans,
  type Fielded,
} from "./fields.js";
import type { MapNode, ScalarNode, SeqNode, YamlNode } from "./yaml-tree.js";

function leaf(raw: string, start = 0): ScalarNode {
  return { kind: "scalar", raw, span: { start, end: start + raw.length } };
}

function inText(text: string, raw: string): ScalarNode {
  const start = text.indexOf(raw);
  if (start < 0) {
    throw new Error(`fixture: ${raw} is not in the text`);
  }
  return leaf(raw, start);
}

function map(entries: Record<string, YamlNode>): MapNode {
  return {
    kind: "map",
    entries: Object.entries(entries).map(([key, value]) => ({ key, value })),
  };
}

function seq(items: YamlNode[]): SeqNode {
  return { kind: "seq", items };
}

function doc(text: string, values: Record<string, string>): Fielded {
  return {
    text,
    tree: map(
      Object.fromEntries(
        Object.entries(values).map(([key, raw]) => [key, inText(text, raw)]),
      ),
    ),
  };
}

const OFF = doc("replicas: 3\nchecksum/secret: aaa111\nimage: nginx\n", {
  replicas: "3",
  "checksum/secret": "aaa111",
  image: "nginx",
});
const MAIN = doc("replicas: 3\nchecksum/secret: bbb222\nimage: nginx\n", {
  replicas: "3",
  "checksum/secret": "bbb222",
  image: "nginx",
});
const CHECKSUM = "/checksum~1secret";

describe("fieldDiff: leaf values", () => {
  it("reports nothing for two equal trees", () => {
    const tree = map({ spec: map({ replicas: leaf("3") }) });

    expect(
      fieldDiff(tree, map({ spec: map({ replicas: leaf("3") }) })),
    ).toEqual({ structure: [], changed: [] });
  });

  it("names a scalar whose raw text differs by its JSON pointer path, and counts it as a value change, not a structural one", () => {
    const left = map({ spec: map({ replicas: leaf("3") }) });
    const right = map({ spec: map({ replicas: leaf("4") }) });

    expect(fieldDiff(left, right)).toEqual({
      structure: [],
      changed: ["/spec/replicas"],
    });
  });

  it("escapes a key that holds a slash or a tilde, so its path names exactly one field", () => {
    const left = map({ "checksum/secret": leaf("a"), "a~b": leaf("x") });
    const right = map({ "checksum/secret": leaf("b"), "a~b": leaf("y") });

    expect(fieldDiff(left, right).changed).toEqual([CHECKSUM, "/a~0b"]);
  });

  it("names a changed list item by its index, and compares the items after it too", () => {
    const left = map({
      containers: seq([map({ image: leaf("a") }), map({ image: leaf("b") })]),
    });
    const right = map({
      containers: seq([map({ image: leaf("a") }), map({ image: leaf("c") })]),
    });

    expect(fieldDiff(left, right).changed).toEqual(["/containers/1/image"]);
  });
});

describe("fieldDiff: structure", () => {
  it("reports a key that only the left side has as added, and one only the right side has as missing, each at its own path", () => {
    const left = map({ spec: map({ replicas: leaf("3"), extra: leaf("x") }) });
    const right = map({ spec: map({ replicas: leaf("3"), gone: leaf("y") }) });

    expect(fieldDiff(left, right).structure).toEqual([
      { path: "/spec/extra", change: "added" },
      { path: "/spec/gone", change: "missing" },
    ]);
  });

  it("reports keys that hold the same set in another order as moved, at the mapping's path", () => {
    const left = map({ a: leaf("1"), b: leaf("2") });
    const right = map({ b: leaf("2"), a: leaf("1") });

    expect(fieldDiff(left, right)).toEqual({
      structure: [{ path: "", change: "moved" }],
      changed: [],
    });
  });

  it("reports a list of another length as resized, at the list's path", () => {
    const left = map({ args: seq([leaf("one"), leaf("two")]) });
    const right = map({ args: seq([leaf("one")]) });

    expect(fieldDiff(left, right).structure).toEqual([
      { path: "/args", change: "resized" },
    ]);
  });

  it("reports a node that is a scalar on one side and a mapping on the other as retyped", () => {
    const left = map({ data: leaf("x") });
    const right = map({ data: map({ key: leaf("x") }) });

    expect(fieldDiff(left, right).structure).toEqual([
      { path: "/data", change: "retyped" },
    ]);
  });

  it("still compares the values under a key both sides have when another key is added", () => {
    const left = map({ a: leaf("1"), extra: leaf("x"), b: leaf("2") });
    const right = map({ a: leaf("9"), b: leaf("2") });
    const diff = fieldDiff(left, right);

    expect(diff.structure).toEqual([{ path: "/extra", change: "added" }]);
    expect(diff.changed).toEqual(["/a"]);
  });

  it("does not compare the items of a list whose length differs, since the positions no longer line up", () => {
    const left = map({ args: seq([leaf("one"), leaf("two")]) });
    const right = map({ args: seq([leaf("changed")]) });

    expect(fieldDiff(left, right).changed).toEqual([]);
  });
});

describe("compareFields: the fields two main renders vary in", () => {
  it("derives every field that differs, leaves each out, and reports no difference between them", () => {
    const report = compareFields(OFF, MAIN, EVERY);
    const again = compareFields(
      doc("replicas: 3\nchecksum/secret: ccc333\nimage: nginx\n", {
        replicas: "3",
        "checksum/secret": "ccc333",
        image: "nginx",
      }),
      MAIN,
      EVERY,
    );

    expect(report).toEqual({
      structure: [],
      differing: [],
      leftOut: [CHECKSUM],
      textDiffers: false,
    });
    expect(again.leftOut).toEqual([CHECKSUM]);
  });

  it("reports text outside every field value as a text difference, such as a comment that moved", () => {
    const moved = doc(
      "# moved\nreplicas: 3\nchecksum/secret: bbb222\nimage: nginx\n",
      {
        replicas: "3",
        "checksum/secret": "bbb222",
        image: "nginx",
      },
    );

    expect(compareFields(OFF, moved, EVERY)).toMatchObject({
      structure: [],
      differing: [],
      textDiffers: true,
    });
  });
});

describe("compareFields: the flag-off comparison leaves out only the fields it is given", () => {
  it("leaves out a field in its set, and does not report it as a difference", () => {
    const report = compareFields(OFF, MAIN, new Set([CHECKSUM]));

    expect(report).toEqual({
      structure: [],
      differing: [],
      leftOut: [CHECKSUM],
      textDiffers: false,
    });
  });

  it("reports a field that differs and is not in its set, and leaves out only the set's fields beside it", () => {
    const changedImage = doc(
      "replicas: 3\nchecksum/secret: bbb222\nimage: nginx:2\n",
      { replicas: "3", "checksum/secret": "bbb222", image: "nginx:2" },
    );
    const report = compareFields(OFF, changedImage, new Set([CHECKSUM]));

    expect(report.differing).toEqual(["/image"]);
    expect(report.leftOut).toEqual([CHECKSUM]);
  });

  it("reports a structural difference even at a path its set leaves out", () => {
    const extra = doc(
      "replicas: 3\nchecksum/secret: bbb222\nimage: nginx\nextra: x\n",
      {
        replicas: "3",
        "checksum/secret": "bbb222",
        image: "nginx",
        extra: "x",
      },
    );
    const report = compareFields(extra, MAIN, new Set([CHECKSUM]));

    expect(report.structure).toEqual([{ path: "/extra", change: "added" }]);
    expect(report.leftOut).toEqual([CHECKSUM]);
  });

  it("lists a left-out field only when both sides hold it, so a field one side lacks is not left out", () => {
    const report = compareFields(OFF, MAIN, new Set(["/gone"]));

    expect(report.leftOut).toEqual([]);
    expect(report.differing).toEqual([CHECKSUM]);
  });

  it("reports text that differs outside the left-out values when every field agrees", () => {
    const commented = doc(
      "replicas: 3\n# new comment\nchecksum/secret: aaa111\nimage: nginx\n",
      { replicas: "3", "checksum/secret": "aaa111", image: "nginx" },
    );

    expect(compareFields(commented, OFF, new Set())).toMatchObject({
      structure: [],
      differing: [],
      textDiffers: true,
    });
  });

  it("does not report a text difference that comes only from left-out values", () => {
    expect(compareFields(OFF, MAIN, new Set([CHECKSUM])).textDiffers).toBe(
      false,
    );
  });

  it("gives no text difference on top of a differing field, which is already a difference", () => {
    const changedImage = doc(
      "replicas: 3\nchecksum/secret: bbb222\nimage: nginx:2\n",
      { replicas: "3", "checksum/secret": "bbb222", image: "nginx:2" },
    );

    expect(compareFields(OFF, changedImage, new Set([CHECKSUM]))).toMatchObject(
      { differing: ["/image"], textDiffers: false },
    );
  });
});

describe("scalarSpans", () => {
  it("maps each scalar's path to its span, with list items by index", () => {
    const tree = map({
      name: leaf("web", 6),
      args: seq([leaf("one", 20)]),
    });
    const spans = scalarSpans(tree);

    expect(spans.get("/name")).toEqual({ start: 6, end: 9 });
    expect(spans.get("/args/0")).toEqual({ start: 20, end: 23 });
    expect(spans.size).toBe(2);
  });
});

describe("maskSpans", () => {
  it("replaces each span with nothing, and leaves the rest of the text as it is", () => {
    const text = "name: web\nimage: nginx\n";

    expect(
      maskSpans(text, [
        { start: 6, end: 9 },
        { start: 17, end: 22 },
      ]),
    ).toBe("name: \nimage: \n");
  });

  it("masks spans given out of order, so an earlier span still lands where it was", () => {
    expect(
      maskSpans("aaa bbb ccc", [
        { start: 8, end: 11 },
        { start: 0, end: 3 },
      ]),
    ).toBe(" bbb ");
  });
});
