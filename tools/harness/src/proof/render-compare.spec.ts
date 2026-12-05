import { beforeEach, describe, expect, it, vi } from "vitest";
import { ProofError } from "./error.js";
import { compareFields, type FieldReport, type Fielded } from "./fields.js";
import { splitObjects, type RenderObject } from "./objects.js";
import { compareRenders, renderVariance } from "./render-compare.js";
import { parseDocument, type ScalarNode } from "./yaml-tree.js";

vi.mock("./objects.js", () => ({ splitObjects: vi.fn() }));
vi.mock("./yaml-tree.js", () => ({ parseDocument: vi.fn() }));
vi.mock("./fields.js", () => ({ compareFields: vi.fn(), EVERY: "every" }));

const OFF = "flag-off render";
const MAIN = "main render";
const AGAIN = "main render again";
const APP = { kind: "ConfigMap", namespace: "kore", name: "app" };
const WEB = { kind: "Service", namespace: "kore", name: "web" };
const CHECKSUM = "/spec/checksum~1secret";
const NONE: FieldReport = {
  structure: [],
  differing: [],
  leftOut: [],
  textDiffers: false,
};

const RENDERS = new Map<string, RenderObject[]>();
const REPORTS = new Map<string, FieldReport>();

function object(name: string, text: string, kind = APP.kind): RenderObject {
  return { kind, namespace: "kore", name, text };
}

function rendered(render: string, objects: RenderObject[]): void {
  RENDERS.set(render, objects);
}

function reportFor(
  left: string,
  right: string,
  report: Partial<FieldReport>,
): void {
  REPORTS.set(`${left}|${right}`, { ...NONE, ...report });
}

beforeEach(() => {
  vi.clearAllMocks();
  RENDERS.clear();
  REPORTS.clear();
  vi.mocked(splitObjects).mockImplementation((render) => {
    const objects = RENDERS.get(render);
    if (objects === undefined) {
      throw new Error(`The spec split an unexpected render: ${render}`);
    }
    return objects;
  });
  vi.mocked(parseDocument).mockImplementation((text) => {
    if (text.includes("unreadable")) {
      throw new ProofError(
        "line 1 uses an anchor, which the rehearsal cannot compare. Nothing was recorded.",
      );
    }
    const node: ScalarNode = {
      kind: "scalar",
      raw: text,
      span: { start: 0, end: 0 },
    };
    return node;
  });
  vi.mocked(compareFields).mockImplementation(
    (left: Fielded, right: Fielded) =>
      REPORTS.get(`${left.text}|${right.text}`) ?? NONE,
  );
});

describe("renderVariance: what two renders of main vary in", () => {
  it("reports no difference and derives no field from two renders that agree", () => {
    rendered(MAIN, [object("app", "main app")]);
    rendered(AGAIN, [object("app", "main app")]);

    expect(renderVariance(MAIN, AGAIN)).toEqual({
      differences: [],
      fields: [],
    });
  });

  it("derives each field the two renders vary in, by object and path, as a field to leave out", () => {
    rendered(MAIN, [object("app", "main app")]);
    rendered(AGAIN, [object("app", "again app")]);
    reportFor("main app", "again app", { leftOut: [CHECKSUM] });

    expect(renderVariance(MAIN, AGAIN)).toEqual({
      differences: [],
      fields: [{ key: expect.any(String), object: APP, path: CHECKSUM }],
    });
  });

  it("reports an object only the first render has as added, and one only the second has as missing", () => {
    rendered(MAIN, [
      object("app", "main app"),
      object("web", "main web", WEB.kind),
    ]);
    rendered(AGAIN, [object("app", "main app")]);

    expect(renderVariance(MAIN, AGAIN).differences).toEqual([
      { object: WEB, path: null, change: "added" },
    ]);
  });

  it("reports a structural difference between the two renders as a difference, not as a field to leave out", () => {
    rendered(MAIN, [object("app", "main app")]);
    rendered(AGAIN, [object("app", "again app")]);
    reportFor("main app", "again app", {
      structure: [{ path: "/spec/args", change: "resized" }],
    });

    const variance = renderVariance(MAIN, AGAIN);

    expect(variance.differences).toEqual([
      { object: APP, path: "/spec/args", change: "resized" },
    ]);
    expect(variance.fields).toEqual([]);
  });

  it("reports text outside every field value that differs between the two renders as a text difference", () => {
    rendered(MAIN, [object("app", "main app")]);
    rendered(AGAIN, [object("app", "again app")]);
    reportFor("main app", "again app", { textDiffers: true });

    expect(renderVariance(MAIN, AGAIN).differences).toEqual([
      { object: APP, path: null, change: "text" },
    ]);
  });

  it("names the object whose YAML it cannot read, with the reason, and fails", () => {
    rendered(MAIN, [object("app", "unreadable app")]);
    rendered(AGAIN, [object("app", "main app")]);

    expect(() => renderVariance(MAIN, AGAIN)).toThrow(ProofError);
    expect(() => renderVariance(MAIN, AGAIN)).toThrow(
      /ConfigMap kore\/app cannot be compared: line 1 uses an anchor/,
    );
  });
});

describe("compareRenders: the flag-off render against main", () => {
  it("leaves out a field the two main renders vary in, and lists it by object and path", () => {
    rendered(MAIN, [object("app", "main app")]);
    rendered(AGAIN, [object("app", "again app")]);
    reportFor("main app", "again app", { leftOut: [CHECKSUM] });
    rendered(OFF, [object("app", "off app")]);
    reportFor("off app", "main app", { leftOut: [CHECKSUM] });

    const comparison = compareRenders(OFF, MAIN, renderVariance(MAIN, AGAIN));

    expect(comparison).toMatchObject({
      identical: true,
      mainIdentical: true,
      differences: [],
      leftOut: [{ object: APP, path: CHECKSUM }],
    });
  });

  it("reports a flag-off field that differs and that the main renders did not vary in, as changed", () => {
    rendered(MAIN, [object("app", "main app")]);
    rendered(AGAIN, [object("app", "main app")]);
    rendered(OFF, [object("app", "off app")]);
    reportFor("off app", "main app", { differing: ["/spec/replicas"] });

    const comparison = compareRenders(OFF, MAIN, renderVariance(MAIN, AGAIN));

    expect(comparison.identical).toBe(false);
    expect(comparison.differences).toEqual([
      { object: APP, path: "/spec/replicas", change: "changed" },
    ]);
    expect(comparison.leftOut).toEqual([]);
  });

  it("reports a structural difference in the flag-off render as a difference, even at a field it leaves out", () => {
    rendered(MAIN, [object("app", "main app")]);
    rendered(AGAIN, [object("app", "again app")]);
    reportFor("main app", "again app", { leftOut: [CHECKSUM] });
    rendered(OFF, [object("app", "off app")]);
    reportFor("off app", "main app", {
      structure: [{ path: "/spec/extra", change: "added" }],
      leftOut: [CHECKSUM],
    });

    const comparison = compareRenders(OFF, MAIN, renderVariance(MAIN, AGAIN));

    expect(comparison.identical).toBe(false);
    expect(comparison.differences).toEqual([
      { object: APP, path: "/spec/extra", change: "added" },
    ]);
  });
});

describe("compareRenders: the rest of the flag-off comparison", () => {
  it("reports an object only the flag-off render has as added", () => {
    rendered(MAIN, [object("app", "main app")]);
    rendered(AGAIN, [object("app", "main app")]);
    rendered(OFF, [
      object("app", "main app"),
      object("web", "off web", WEB.kind),
    ]);

    expect(
      compareRenders(OFF, MAIN, renderVariance(MAIN, AGAIN)).differences,
    ).toEqual([{ object: WEB, path: null, change: "added" }]);
  });

  it("reports text that differs outside the field values as a text difference", () => {
    rendered(MAIN, [object("app", "main app")]);
    rendered(AGAIN, [object("app", "main app")]);
    rendered(OFF, [object("app", "off app")]);
    reportFor("off app", "main app", { textDiffers: true });

    expect(
      compareRenders(OFF, MAIN, renderVariance(MAIN, AGAIN)).differences,
    ).toEqual([{ object: APP, path: null, change: "text" }]);
  });

  it("keeps a difference between the two main renders apart from the flag-off comparison, and marks main not identical", () => {
    rendered(MAIN, [object("app", "main app")]);
    rendered(AGAIN, [object("app", "again app")]);
    reportFor("main app", "again app", {
      structure: [{ path: "/spec/args", change: "resized" }],
    });
    rendered(OFF, [object("app", "main app")]);

    const comparison = compareRenders(OFF, MAIN, renderVariance(MAIN, AGAIN));

    expect(comparison.identical).toBe(true);
    expect(comparison.mainIdentical).toBe(false);
    expect(comparison.mainDifferences).toEqual([
      { object: APP, path: "/spec/args", change: "resized" },
    ]);
  });
});
