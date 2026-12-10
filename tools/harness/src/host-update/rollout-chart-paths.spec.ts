import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  CHART_PACKAGE_SCRIPT,
  CHART_PATHS,
  CHART_SOURCES,
} from "./rollout-chart-paths.js";

type Component = {
  name: string;
  phase: string;
  chart?: string;
  source?: string;
};

const repoFile = (path: string) =>
  readFileSync(new URL(`../../../../${path}`, import.meta.url), "utf8");

const packagedNames = (): string[] => {
  const block = /names=\(\n([\s\S]*?)\n\)/.exec(repoFile(CHART_PACKAGE_SCRIPT));
  const body = block?.[1];
  if (body === undefined) {
    throw new Error(
      `No names=( block in ${CHART_PACKAGE_SCRIPT}. Keep the chart list in that block, one name per line.`,
    );
  }
  return body.split("\n").map((line) => line.trim());
};

const catalogComponents = (): Component[] =>
  (
    JSON.parse(repoFile("infra/catalog/components.yaml")) as {
      components: Component[];
    }
  ).components;

const configurationFolder = (name: string): string | undefined => {
  const component = catalogComponents().find(
    (candidate) =>
      candidate.name === name && candidate.phase === "configuration",
  );
  return component?.chart ?? component?.source;
};

describe("rollout chart paths", () => {
  it("lists the charts in the same names and order as the package script", () => {
    expect(Object.keys(CHART_SOURCES)).toEqual(packagedNames());
  });

  it("points each chart at the folder its configuration component names in the catalog", () => {
    for (const [name, folder] of Object.entries(CHART_SOURCES)) {
      expect(configurationFolder(name), name).toBe(folder);
    }
  });

  it("includes the package script among the paths it compares", () => {
    expect(CHART_PATHS).toContain(CHART_PACKAGE_SCRIPT);
    expect(CHART_PATHS).toEqual([
      CHART_PACKAGE_SCRIPT,
      ...Object.values(CHART_SOURCES),
    ]);
  });
});
