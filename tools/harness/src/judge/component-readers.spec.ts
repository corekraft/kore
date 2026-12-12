import { describe, expect, it } from "vitest";
import {
  componentReaderOf,
  NO_FEATURE_FLAG,
  type BaseFile,
  type HeadSources,
} from "./component-readers.js";

const ENTRY = "tools/kore/src/cluster/canary-prober-main.ts";
const PROBE = "tools/kore/src/cluster/canary-probe.ts";
const APP = "tools/kore/src/app/app.ts";
const LOG = "tools/kore/src/cluster/canary-log.ts";

const catalogOf = (components: unknown[]): string =>
  JSON.stringify({ components });

const baseWith =
  (text: string | undefined): BaseFile =>
  async () =>
    text;

const headOf = (
  files: Record<string, string | undefined>,
  listed: readonly string[] | undefined = Object.keys(files),
): HeadSources => ({
  list: async () => listed,
  read: async (path) => files[path],
});

const EMPTY_HEAD = headOf({});

describe("componentReaderOf lists the components of the base catalog", () => {
  it("lists each component with its feature flag and entry", async () => {
    const reader = await componentReaderOf(
      baseWith(
        catalogOf([
          {
            name: "kore-canary-prober",
            featureFlag: "canary-prober",
            entry: ENTRY,
          },
        ]),
      ),
      EMPTY_HEAD,
    );
    expect(reader.components()).toStrictEqual([
      { name: "kore-canary-prober", flag: "canary-prober", entry: ENTRY },
    ]);
  });

  it("refuses a file of a component with no entry, by leaving the component out of the list", async () => {
    const reader = await componentReaderOf(
      baseWith(
        catalogOf([
          { name: "kore-canary-prober", featureFlag: "canary-prober" },
        ]),
      ),
      EMPTY_HEAD,
    );
    expect(reader.components()).toStrictEqual([]);
  });

  it("gives a component with no feature flag a name that no overlay can set", async () => {
    const reader = await componentReaderOf(
      baseWith(catalogOf([{ name: "kore-cli", entry: ENTRY }])),
      EMPTY_HEAD,
    );
    expect(reader.components()).toStrictEqual([
      { name: "kore-cli", flag: NO_FEATURE_FLAG, entry: ENTRY },
    ]);
    expect(NO_FEATURE_FLAG).not.toMatch(/^[a-z][a-z0-9-]*$/);
  });

  it("keeps a component whose flag is on in one environment beside the others that share its entry", async () => {
    const reader = await componentReaderOf(
      baseWith(
        catalogOf([
          {
            name: "kore-canary-prober",
            featureFlag: "canary-prober",
            entry: ENTRY,
          },
          { name: "kore-canary-log", featureFlag: "canary-log", entry: ENTRY },
        ]),
      ),
      EMPTY_HEAD,
    );
    expect(reader.components()).toStrictEqual([
      { name: "kore-canary-prober", flag: "canary-prober", entry: ENTRY },
      { name: "kore-canary-log", flag: "canary-log", entry: ENTRY },
    ]);
  });
});

describe("componentReaderOf refuses every file when the base catalog cannot be read", () => {
  it("reports no components when the base commit has no catalog", async () => {
    const reader = await componentReaderOf(baseWith(undefined), EMPTY_HEAD);
    expect(reader.components()).toBeUndefined();
  });

  it("reports no components when the catalog is not JSON", async () => {
    const reader = await componentReaderOf(
      baseWith("{ components: ["),
      EMPTY_HEAD,
    );
    expect(reader.components()).toBeUndefined();
  });

  it("reports no components when the catalog is not an object with a components list", async () => {
    const reader = await componentReaderOf(baseWith("null"), EMPTY_HEAD);
    expect(reader.components()).toBeUndefined();
  });

  it("reports no components when a component has no name", async () => {
    const reader = await componentReaderOf(
      baseWith(catalogOf([{ featureFlag: "canary-prober", entry: ENTRY }])),
      EMPTY_HEAD,
    );
    expect(reader.components()).toBeUndefined();
  });
});

describe("componentReaderOf reads the head sources and their imports", () => {
  it("reads each module specifier a source imports, as written", async () => {
    const reader = await componentReaderOf(
      baseWith(catalogOf([])),
      headOf({
        [ENTRY]: `import { probe } from "./canary-probe.js";\nimport { z } from "zod";\n`,
        [PROBE]: "export const probe = 1;\n",
      }),
    );
    expect(reader.importsOf(ENTRY)).toStrictEqual(["./canary-probe.js", "zod"]);
    expect(reader.importsOf(PROBE)).toStrictEqual([]);
  });

  it("reads a multi-line import and a re-export from another module", async () => {
    const reader = await componentReaderOf(
      baseWith(catalogOf([])),
      headOf({
        [ENTRY]: `import {\n  probe,\n} from "./canary-probe.js";\nexport { log } from "./canary-log.js";\n`,
      }),
    );
    expect(reader.importsOf(ENTRY)).toStrictEqual([
      "./canary-probe.js",
      "./canary-log.js",
    ]);
  });

  it("shows an import from other code, so a file that other code reaches is seen", async () => {
    const reader = await componentReaderOf(
      baseWith(catalogOf([])),
      headOf({
        [APP]: `import { probe } from "../cluster/canary-probe.js";\n`,
        [PROBE]: "export const probe = 1;\n",
      }),
    );
    expect(reader.importsOf(APP)).toStrictEqual(["../cluster/canary-probe.js"]);
  });

  it("answers no sources when the head source tree cannot be listed", async () => {
    const unlisted: HeadSources = {
      list: async () => undefined,
      read: async () => undefined,
    };
    const reader = await componentReaderOf(baseWith(catalogOf([])), unlisted);
    expect(reader.sources()).toBeUndefined();
  });

  it("answers no imports for a source whose text cannot be read, so the reach check refuses", async () => {
    const reader = await componentReaderOf(
      baseWith(catalogOf([])),
      headOf({ [ENTRY]: `import "./canary-probe.js";\n` }, [ENTRY, PROBE]),
    );
    expect(reader.sources()).toStrictEqual([ENTRY, PROBE]);
    expect(reader.importsOf(PROBE)).toBeUndefined();
  });

  it("answers no imports for a path that the head source tree does not list", async () => {
    const reader = await componentReaderOf(
      baseWith(catalogOf([])),
      headOf({ [PROBE]: "export const probe = 1;\n" }, [PROBE]),
    );
    expect(reader.importsOf(LOG)).toBeUndefined();
  });
});
