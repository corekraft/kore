import { describe, expect, it } from "vitest";
import {
  convertHeaderText,
  planAdrHeaderConversion,
  type FileWrite,
  type TreeFile,
} from "../scripts/convert-adr-headers.js";

// ADR: 0193 (the code header form, from its 2026-11-28 Refinements)

// Each sample is built from joined rows, so no line of this file starts with a
// marker: the converter and kb-check read every tracked code line.
const rows = (...lines: string[]): string => lines.join("\n");

describe("convertHeaderText: a header that links one ADR", () => {
  it("rewrites a Docs: header to the ADR's bare number", () => {
    expect(
      convertHeaderText(
        rows(
          "// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md",
          "",
          'import x from "y";',
        ),
        "src/a.ts",
      ),
    ).toBe(rows("// ADR: 0193", "", 'import x from "y";'));
  });

  it("keeps a parenthesised note after the number", () => {
    expect(
      convertHeaderText(
        "// Docs: docs/decisions/0034-registry-authentication-and-authorization.md (stream-only Secrets)\n",
        "src/a.ts",
      ),
    ).toBe("// ADR: 0034 (stream-only Secrets)\n");
  });

  it("keeps a trailing period of a note that ends a sentence", () => {
    expect(
      convertHeaderText(
        rows(
          "// Docs: docs/decisions/0166-an-app-is-a-service.md (admission binds an image to its record).",
          "// Issue 1556: the rest of the header.",
        ),
        "src/a.ts",
      ),
    ).toBe(
      rows(
        "// ADR: 0166 (admission binds an image to its record).",
        "// Issue 1556: the rest of the header.",
      ),
    );
  });

  it("keeps the number and anchor of a link with an anchor", () => {
    expect(
      convertHeaderText(
        "// Docs: docs/decisions/0001-first.md#step-2\n",
        "src/a.ts",
      ),
    ).toBe("// ADR: 0001#step-2\n");
  });

  it("keeps CRLF line endings", () => {
    expect(
      convertHeaderText(
        "// Docs: docs/decisions/0193-x.md\r\nimport a;\r\n",
        "src/a.ts",
      ),
    ).toBe("// ADR: 0193\r\nimport a;\r\n");
  });
});

describe("convertHeaderText: a header that links several ADRs or a plan", () => {
  it("writes each ADR of a comma list on its own line", () => {
    expect(
      convertHeaderText(
        "// Docs: docs/decisions/0163-one-zone.md, docs/decisions/0164-the-domain.md\n",
        "src/a.ts",
      ),
    ).toBe("// ADR: 0163\n// ADR: 0164\n");
  });

  it("puts a plan path after an ADR under its own Docs: label", () => {
    expect(
      convertHeaderText(
        "// Docs: docs/decisions/0193-x.md; infra/plans/18-product-lanes.md (Step 1b, the capability ladder)\n",
        "src/a.ts",
      ),
    ).toBe(
      "// ADR: 0193\n// Docs: infra/plans/18-product-lanes.md (Step 1b, the capability ladder)\n",
    );
  });

  it("puts an ops path before an ADR under its own Docs: label", () => {
    expect(
      convertHeaderText(
        "// Docs: docs/operations/backups.md, docs/decisions/0042-x.md\n",
        "src/a.ts",
      ),
    ).toBe("// Docs: docs/operations/backups.md\n// ADR: 0042\n");
  });
});

describe("convertHeaderText: continuation lines of a header", () => {
  it("converts an and-led continuation line that follows a header line", () => {
    expect(
      convertHeaderText(
        rows(
          "// Docs: docs/decisions/0152-one-node-capacity.md",
          "// and docs/decisions/0151-host-and-k3s-changes.md",
          "",
          "const x = 1;",
        ),
        "src/a.ts",
      ),
    ).toBe(rows("// ADR: 0152", "// ADR: 0151", "", "const x = 1;"));
  });

  it("converts a bare continuation line and keeps the prose line after it", () => {
    expect(
      convertHeaderText(
        rows(
          "// Docs: docs/decisions/0045-static-frontends.md (the template images),",
          "// docs/decisions/0181-namespaces-delivered.md,",
          "// infra/plans/15-next-horizon.md Step 4 (issue 1884).",
        ),
        "src/a.ts",
      ),
    ).toBe(
      rows(
        "// ADR: 0045 (the template images)",
        "// ADR: 0181",
        "// infra/plans/15-next-horizon.md Step 4 (issue 1884).",
      ),
    );
  });

  it("drops a dangling and that ends an ADR line before the next ADR line", () => {
    expect(
      convertHeaderText(
        rows(
          "// Docs: docs/decisions/0055-registry-credential-rotation.md and",
          "// docs/decisions/0058-registry-transport-tls.md",
          "// Live: needs a running local profile.",
        ),
        "src/a.ts",
      ),
    ).toBe(
      rows(
        "// ADR: 0055",
        "// ADR: 0058",
        "// Live: needs a running local profile.",
      ),
    );
  });

  it("leaves a comment that starts with an ADR path but follows no header", () => {
    const text = rows(
      "const x = 1;",
      "// docs/decisions/0009-ninth.md keeps the rule in prose",
    );
    expect(convertHeaderText(text, "src/a.ts")).toBe(text);
  });
});

describe("convertHeaderText: a Docs: link that sits mid-sentence", () => {
  it("moves the link onto its own ADR line after the prose before it", () => {
    expect(
      convertHeaderText(
        rows(
          "// The foreign names that get a certificate of their own (ADR 0157, issue 1678).",
          "// the platform holds none for a zone it does not control. Docs: docs/decisions/0161-cert-manager.md",
          "// Only kore reads the spec files here.",
        ),
        "src/a.ts",
      ),
    ).toBe(
      rows(
        "// The foreign names that get a certificate of their own (ADR 0157, issue 1678).",
        "// the platform holds none for a zone it does not control.",
        "// ADR: 0161",
        "// Only kore reads the spec files here.",
      ),
    );
  });
});

describe("convertHeaderText: lines that are not ADR headers", () => {
  it("leaves Docs: and Plan: headers that name no ADR", () => {
    const text = rows(
      "// Docs: infra/plans/4-knowledge.md#step-3-knowledge-health-check",
      "// Plan: infra/plans/14-test-tiers.md",
    );
    expect(convertHeaderText(text, "src/a.ts")).toBe(text);
  });

  it("leaves a Docs: link to a decisions file that is not an ADR", () => {
    const text = "// Docs: docs/decisions/README.md\n";
    expect(convertHeaderText(text, "src/a.ts")).toBe(text);
  });

  it("leaves prose and string literals that mention an ADR path", () => {
    const text = rows(
      "// The exemption check reads the ADRs' status lines from docs/decisions.",
      'const path = "docs/decisions/0001-first.md";',
    );
    expect(convertHeaderText(text, "src/a.ts")).toBe(text);
  });

  it("refuses a header shape it cannot convert, naming the file and line", () => {
    expect(() =>
      convertHeaderText(
        rows("import a;", "// Docs: see docs/decisions/0042-x.md for the rule"),
        "src/a.ts",
      ),
    ).toThrow(
      "src/a.ts:2: cannot convert the ADR link in this header; keep each ADR link on its own line, with only a note or a plan path beside it",
    );
  });
});

describe("convertHeaderText: running it again changes nothing", () => {
  const samples = [
    "// Docs: docs/decisions/0034-registry-authentication-and-authorization.md (stream-only Secrets)\n",
    "// Docs: docs/decisions/0163-one-zone.md, docs/decisions/0164-the-domain.md\n",
    "// Docs: docs/decisions/0193-x.md; infra/plans/18-product-lanes.md (Step 1b)\n",
    "// Docs: docs/operations/backups.md, docs/decisions/0042-x.md\n",
    rows(
      "// Docs: docs/decisions/0152-a.md",
      "// and docs/decisions/0151-b.md",
      "// infra/plans/15-next-horizon.md Step 4.",
    ),
    rows(
      "// The foreign names (ADR 0157).",
      "// the platform holds none. Docs: docs/decisions/0161-cert.md",
    ),
  ];

  it.each(samples)("returns a converted header unchanged: %s", (sample) => {
    const once = convertHeaderText(sample, "src/a.ts");
    expect(convertHeaderText(once, "src/a.ts")).toBe(once);
  });
});

describe("planAdrHeaderConversion: a tree to the files it rewrites", () => {
  const tree: TreeFile[] = [
    {
      path: "src/a.ts",
      text: rows(
        "// Docs: docs/decisions/0001-first.md",
        "export const a = 1;",
      ),
    },
    { path: "src/b.ts", text: "export const b = 2;\n" },
    {
      path: "docs/notes.md",
      text: "// Docs: docs/decisions/0001-first.md\n",
    },
  ];

  it("returns only the code files whose header changes, never markdown", () => {
    expect(planAdrHeaderConversion(tree)).toEqual([
      { path: "src/a.ts", text: rows("// ADR: 0001", "export const a = 1;") },
    ]);
  });

  it("returns no file operations when run again over its own output", () => {
    const writes: FileWrite[] = planAdrHeaderConversion(tree);
    const rewritten: TreeFile[] = tree.map((file) => {
      const write = writes.find((entry) => entry.path === file.path);
      return write ? { path: file.path, text: write.text } : file;
    });
    expect(planAdrHeaderConversion(rewritten)).toEqual([]);
  });

  it("refuses the whole tree when one header cannot convert, so no file is written", () => {
    expect(() =>
      planAdrHeaderConversion([
        ...tree,
        { path: "src/c.ts", text: "// Docs: see docs/decisions/0002-x.md\n" },
      ]),
    ).toThrow("src/c.ts:1: cannot convert the ADR link in this header");
  });
});

describe("planAdrHeaderConversion: a path prefix runs one batch of the tree", () => {
  const batchTree: TreeFile[] = [
    {
      path: "tools/kore/src/platform/a.ts",
      text: "// Docs: docs/decisions/0001-first.md\n",
    },
    {
      path: "tools/kore/src/platform/sub/b.ts",
      text: "// Docs: docs/decisions/0002-second.md\n",
    },
    {
      path: "tools/kore/src/platformx/c.ts",
      text: "// Docs: docs/decisions/0003-third.md\n",
    },
    {
      path: "tools/kore/src/config/d.ts",
      text: "// Docs: docs/decisions/0004-fourth.md\n",
    },
  ];
  const platformWrites: FileWrite[] = [
    { path: "tools/kore/src/platform/a.ts", text: "// ADR: 0001\n" },
    { path: "tools/kore/src/platform/sub/b.ts", text: "// ADR: 0002\n" },
  ];

  it("converts only the files under the prefix directory, its subdirectories included", () => {
    expect(
      planAdrHeaderConversion(batchTree, "tools/kore/src/platform"),
    ).toEqual(platformWrites);
  });

  it("reads a trailing slash on the prefix as the same directory", () => {
    expect(
      planAdrHeaderConversion(batchTree, "tools/kore/src/platform/"),
    ).toEqual(platformWrites);
  });

  it("converts every file when no prefix is given", () => {
    const paths = planAdrHeaderConversion(batchTree).map((write) => write.path);
    expect(paths).toEqual(batchTree.map((file) => file.path));
  });
});
