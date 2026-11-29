import { describe, expect, it } from "vitest";
import { splitObjects } from "./objects.js";

const RENDER = [
  "---",
  "# Source: app/templates/config.yaml",
  "kind: ConfigMap",
  "metadata:",
  "  name: app",
  "  namespace: kore",
  "data:",
  "  key: value",
  "---",
  "kind: Service",
  "metadata:",
  "  name: web",
  "  namespace: kore",
  "",
].join("\n");

describe("splitObjects", () => {
  it("splits a multi-document render into objects whose texts rebuild the render exactly", () => {
    const objects = splitObjects(RENDER);

    expect(objects.map((object) => object.text).join("")).toBe(RENDER);
    expect(objects).toHaveLength(2);
    expect(objects[0]).toMatchObject({
      kind: "ConfigMap",
      namespace: "kore",
      name: "app",
    });
    expect(objects[1]).toMatchObject({
      kind: "Service",
      namespace: "kore",
      name: "web",
    });
  });

  it("keeps a document's leading comment inside that document's text", () => {
    const [first] = splitObjects(RENDER);

    expect(
      first?.text.startsWith("---\n# Source: app/templates/config.yaml"),
    ).toBe(true);
  });

  it("names a cluster-scoped object with an empty namespace", () => {
    const [only] = splitObjects(
      ["kind: Namespace", "metadata:", "  name: kore", ""].join("\n"),
    );

    expect(only).toMatchObject({
      kind: "Namespace",
      namespace: "",
      name: "kore",
    });
  });

  it("reads the metadata name and namespace, unquoted, and ignores a nested name key", () => {
    const [only] = splitObjects(
      [
        "kind: Deployment",
        "metadata:",
        "  labels:",
        "    name: decoy",
        "  name: 'web'",
        '  namespace: "kore"',
        "",
      ].join("\n"),
    );

    expect(only).toMatchObject({
      kind: "Deployment",
      namespace: "kore",
      name: "web",
    });
  });

  it("returns one object with empty identity for a render that holds no kind", () => {
    const [only] = splitObjects("# nothing rendered\n");

    expect(only).toMatchObject({ kind: "", namespace: "", name: "" });
  });
});
