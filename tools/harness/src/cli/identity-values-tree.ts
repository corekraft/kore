import { ALLOWED } from "./identity-values-scope.js";

export const REGULAR = "100644 blob ";
export const VALUES = `${ALLOWED.chart}/values.yaml`;

function records(listing: string): string[] {
  return listing.split("\0").filter((record) => record !== "");
}

export function chartTreeSame(before: string, after: string): boolean {
  const own = (record: string) => record.endsWith(`\t${VALUES}`);
  const split = (listing: string) => {
    const all = records(listing);
    return { own: all.filter(own), rest: all.filter((r) => !own(r)) };
  };
  const [was, now] = [split(before), split(after)];
  return (
    [was.own, now.own].every(
      ([only, ...more]) => more.length === 0 && only?.startsWith(REGULAR),
    ) && was.rest.join("\0") === now.rest.join("\0")
  );
}

export function ancestorCharts(path: string): string[] {
  const parts = path.split("/").slice(0, -1);
  const directories = parts.map((_part, at) =>
    parts.slice(0, at + 1).join("/"),
  );
  return [
    ...directories.map((directory) => `${directory}/Chart.yaml`),
    "Chart.yaml",
  ];
}

export function isPlainLayer(text: string): boolean {
  try {
    const layer: unknown = JSON.parse(text);
    return (
      typeof layer === "object" &&
      layer !== null &&
      !Array.isArray(layer) &&
      !Object.hasOwn(layer, "features")
    );
  } catch {
    return false;
  }
}
