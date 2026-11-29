import { describe, expect, it } from "vitest";
import { compareRenders } from "./render-compare.js";

/** One rendered Kubernetes object, as a document separated by `---`. */
function config(name: string, data: string): string {
  return [
    "---",
    "kind: ConfigMap",
    "metadata:",
    `  name: ${name}`,
    "  namespace: kore",
    "data:",
    `  value: ${data}`,
    "",
  ].join("\n");
}

const SERVICE = [
  "---",
  "kind: Service",
  "metadata:",
  "  name: web",
  "  namespace: kore",
  "",
].join("\n");

describe("compareRenders", () => {
  it("reports identical when the flag-off render matches main byte for byte", () => {
    const main = config("app", "one") + SERVICE;

    expect(compareRenders(main, main)).toEqual({ identical: true });
  });

  it("names the changed object by kind, namespace and name", () => {
    const main = config("app", "one") + SERVICE;
    const off = config("app", "two") + SERVICE;

    expect(compareRenders(off, main)).toEqual({
      identical: false,
      change: "changed",
      object: { kind: "ConfigMap", namespace: "kore", name: "app" },
    });
  });

  it("names an object that main renders and the flag-off render lacks as missing", () => {
    const main = config("app", "one") + SERVICE;
    const off = config("app", "one");

    expect(compareRenders(off, main)).toEqual({
      identical: false,
      change: "missing",
      object: { kind: "Service", namespace: "kore", name: "web" },
    });
  });

  it("names an object the flag-off render adds beyond main as added", () => {
    const main = config("app", "one");
    const off = config("app", "one") + SERVICE;

    expect(compareRenders(off, main)).toEqual({
      identical: false,
      change: "added",
      object: { kind: "Service", namespace: "kore", name: "web" },
    });
  });

  it("names the first object out of order when the same objects come in another order", () => {
    const main = config("app", "one") + SERVICE;
    const off = SERVICE + config("app", "one");

    expect(compareRenders(off, main)).toEqual({
      identical: false,
      change: "moved",
      object: { kind: "Service", namespace: "kore", name: "web" },
    });
  });

  it("names the first changed object when several differ, in the flag-off render's order", () => {
    const main = config("app", "one") + config("cache", "one");
    const off = config("app", "two") + config("cache", "two");

    expect(compareRenders(off, main)).toMatchObject({
      change: "changed",
      object: { name: "app" },
    });
  });
});
