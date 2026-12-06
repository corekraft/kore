import { describe, expect, it } from "vitest";
import { parseDiff } from "./diff.js";

describe("parseDiff reads the change status a header names", () => {
  it("reports a file whose header says it is new as added", () => {
    const diff =
      "diff --git a/src/new.ts b/src/new.ts\nnew file mode 100644\n@@ -0,0 +1 @@\n+x";
    expect(parseDiff(diff)[0]).toMatchObject({
      path: "src/new.ts",
      status: "added",
    });
  });

  it("reports a file whose header says it was copied as copied, from its source", () => {
    const [file] = parseDiff(
      [
        "diff --git a/src/a.ts b/src/b.ts",
        "similarity index 100%",
        "copy from src/a.ts",
        "copy to src/b.ts",
      ].join("\n"),
    );
    expect(file).toMatchObject({
      path: "src/b.ts",
      previousPath: "src/a.ts",
      status: "copied",
    });
  });

  it("reports a renamed file as renamed", () => {
    const [renamed] = parseDiff(
      [
        "diff --git a/platform/gate.ts b/platform/gate-support.ts",
        "similarity index 90%",
        "rename from platform/gate.ts",
        "rename to platform/gate-support.ts",
      ].join("\n"),
    );
    expect(renamed?.status).toBe("renamed");
  });

  it("reports a file with no status header as modified", () => {
    const [plain] = parseDiff("diff --git a/a.ts b/a.ts\n@@ -1 +1 @@\n+x");
    expect(plain?.status).toBe("modified");
  });

  it("reports a deleted file as modified, since its deletion has its own flag", () => {
    const [deleted] = parseDiff(
      "diff --git a/old.ts b/old.ts\ndeleted file mode 100644\n@@ -1 +0,0 @@\n-x",
    );
    expect(deleted).toMatchObject({ deleted: true, status: "modified" });
  });
});
