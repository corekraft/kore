import { expect, it, vi } from "vitest";
import { IdentityHelmComparer } from "./identity-helm.js";

const base = "a".repeat(40);
const head = "b".repeat(40);
const context = (readBlob: (id: string) => string) => ({
  base,
  head,
  readBlob,
});
const change = {
  path: "charts/app/templates/cm.yaml",
  before: "c".repeat(40),
  after: "d".repeat(40),
};

it.each([
  ["charts/app/templates/cm.yaml", "helm"],
  ["templates/_helpers.tpl", "helm"],
  ["charts/app/values.yaml", null],
  ["src/templates.ts", null],
])("reports the language of %s", (path, language) => {
  expect(
    new IdentityHelmComparer(vi.fn(), { materialize: vi.fn() }).language(path),
  ).toBe(language);
});

const chartListing = `100644 blob ${"e".repeat(40)}\tcharts/app/Chart.yaml\x00100644 blob ${"f".repeat(40)}\tcharts/app/templates/cm.yaml\0`;

function setup(rendered: [string, string]) {
  const dispose = vi.fn();
  const materialize = vi.fn(() => ({ dir: "/tmp/chart", dispose }));
  const parsed = [...rendered];
  const runner = vi.fn((command: string, args: string[]) => {
    if (command === "helm") {
      return "rendered";
    }
    if (command === "yq") {
      return parsed.shift() ?? "";
    }
    if (args.includes("--name-only")) {
      return args.at(-1) === "charts/app/Chart.yaml"
        ? "charts/app/Chart.yaml\x00"
        : "";
    }
    return chartListing;
  });
  return { dispose, materialize, runner };
}

it.each([
  ['{"a":1}\n', null],
  ['{"a":2}\n', "rendered chart values differ"],
])(
  "compares the parsed helm template output of both commits",
  (second, reason) => {
    const { materialize, runner, dispose } = setup(['{"a":1}\n', second]);
    const comparer = new IdentityHelmComparer(runner, { materialize });
    expect(
      comparer.compare(
        change,
        context(() => "x"),
      ),
    ).toBe(reason);
    expect(materialize).toHaveBeenCalledWith([
      { path: "Chart.yaml", content: "x" },
      { path: "templates/cm.yaml", content: "x" },
    ]);
    expect(dispose).toHaveBeenCalledTimes(2);
    expect(runner.mock.calls.filter(([c]) => c === "helm")).toHaveLength(2);
  },
);

it("fails as unsupported when no Chart.yaml encloses the path", () => {
  const runner = vi.fn(() => "");
  expect(() =>
    new IdentityHelmComparer(runner, { materialize: vi.fn() }).compare(
      change,
      context(() => ""),
    ),
  ).toThrow("no Chart.yaml encloses charts/app/templates/cm.yaml");
});

it("removes the rendered workspace even when helm fails", () => {
  const dispose = vi.fn();
  const runner = vi.fn((command: string) => {
    if (command === "helm") {
      throw new Error("helm template failed");
    }
    return chartListing;
  });
  const comparer = new IdentityHelmComparer(runner, {
    materialize: () => ({ dir: "/tmp/x", dispose }),
  });
  expect(() =>
    comparer.compare(
      change,
      context(() => ""),
    ),
  ).toThrow("helm template failed");
  expect(dispose).toHaveBeenCalledOnce();
});
