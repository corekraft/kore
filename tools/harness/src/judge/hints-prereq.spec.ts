import { describe, expect, it } from "vitest";
import { prereqSplit } from "./hints-prereq.js";
import { add, ctx, del, file, type Line } from "./tooling.fixtures.js";

const CATALOG = "infra/catalog/flags.yaml";
const OWNER = "service-listener-sets";

const NAMED: Line[] = [
  ctx(`        "name": "${OWNER}",`),
  ctx('        "kind": "feature",'),
  ctx('        "applies": ["local", "vps", "managed-example"],'),
];

const WRAPPED: Line[] = [
  del(
    '        "requires": ["platform-shared-gateway", "platform-hostname-ownership"]',
  ),
  add('        "requires":'),
  add("          ["),
  add('            "platform-shared-gateway",'),
  add('            "platform-hostname-ownership",'),
  add('            "suborg-tenancy"'),
  add("          ]"),
  ctx("      },"),
];

const catalog = (...hunks: Line[][]) => file(CATALOG, hunks);

describe("prereqSplit reads a requires list that a catalog diff adds", () => {
  it("names the owner of a wrapped requires list and removes its added lines", () => {
    const other = file("tools/kore/src/images/registry.ts", [
      [ctx("export {};"), add('if (on("suborg-tenancy")) {')],
    ]);
    const files = [catalog([...NAMED, ...WRAPPED]), other];

    const { kept, owners } = prereqSplit(files);

    expect(owners).toEqual([OWNER]);
    expect(kept[0]?.added).toEqual([]);
    expect(kept[0]?.addedLines).toEqual([]);
    expect(kept[1]).toBe(other);
  });

  it("names the owner of a requires list written on one line", () => {
    const oneLine = catalog([
      ...NAMED,
      del('        "requires": ["platform-shared-gateway"]'),
      add('        "requires": ["platform-shared-gateway", "suborg-tenancy"]'),
      ctx("      },"),
    ]);

    expect(prereqSplit([oneLine]).owners).toEqual([OWNER]);
  });

  it("names no owner when the hunk shows no name line above the list", () => {
    const files = [catalog(WRAPPED)];

    const result = prereqSplit(files);

    expect(result.owners).toEqual([]);
    expect(result.kept).toEqual(files);
  });

  it("names the owner of each hunk, in the order they appear", () => {
    const otherName = [ctx('        "name": "other-flag",')];
    const otherOneLine = [
      del('        "requires": ["platform-shared-gateway"]'),
      add('        "requires": ["platform-shared-gateway", "suborg-tenancy"]'),
    ];

    const result = prereqSplit([
      catalog([...NAMED, ...WRAPPED], [...otherName, ...otherOneLine]),
    ]);

    expect(result.owners).toEqual([OWNER, "other-flag"]);
  });
});

describe("prereqSplit leaves a catalog diff uncovered when it adds more than a requires list", () => {
  it("names no owner when the hunk shows no name line above the list", () => {
    const files = [catalog(WRAPPED)];

    const result = prereqSplit(files);

    expect(result.owners).toEqual([]);
    expect(result.kept).toEqual(files);
  });

  it("names no owner when the hunk adds a new name line", () => {
    const files = [
      catalog([
        add('        "name": "new-flag",'),
        ctx('        "kind": "feature",'),
        ...WRAPPED,
      ]),
    ];

    expect(prereqSplit(files)).toEqual({ kept: files, owners: [] });
  });

  it("names no owner when the hunk starts inside a requires list", () => {
    const files = [
      catalog([
        ctx('            "platform-shared-gateway",'),
        add('            "suborg-tenancy"'),
        ctx("          ]"),
      ]),
    ];

    expect(prereqSplit(files)).toEqual({ kept: files, owners: [] });
  });

  it("does not carry a name line from one hunk into the next", () => {
    const files = [catalog([...NAMED, ...WRAPPED], WRAPPED)];

    expect(prereqSplit(files)).toEqual({ kept: files, owners: [] });
  });

  it("leaves a catalog file alone when an added list line holds more than a name", () => {
    const files = [
      catalog([
        ...NAMED,
        add('        "requires":'),
        add("          ["),
        add('            "platform-shared-gateway": true,'),
        add("          ]"),
      ]),
    ];

    expect(prereqSplit(files)).toEqual({ kept: files, owners: [] });
  });

  it("leaves a catalog file with no added line alone", () => {
    const files = [
      catalog([
        ...NAMED,
        ctx('        "requires": ["platform-shared-gateway"]'),
      ]),
    ];

    expect(prereqSplit(files)).toEqual({ kept: files, owners: [] });
  });
});

describe("prereqSplit leaves a file it does not own as it is", () => {
  it("leaves a file outside the catalog path as it is", () => {
    const files = [file("apps/example/flags.yaml", [[...NAMED, ...WRAPPED]])];

    expect(prereqSplit(files)).toEqual({ kept: files, owners: [] });
  });

  it("leaves a deleted or renamed catalog file as it is", () => {
    const deleted = { ...catalog([...NAMED, ...WRAPPED]), deleted: true };
    const renamed = file(
      CATALOG,
      [[...NAMED, ...WRAPPED]],
      "infra/catalog/old.yaml",
    );

    expect(prereqSplit([deleted]).owners).toEqual([]);
    expect(prereqSplit([renamed]).owners).toEqual([]);
  });
});
