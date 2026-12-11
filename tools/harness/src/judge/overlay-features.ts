import { isDeepStrictEqual } from "node:util";

export type OverlayFeatures = Record<string, unknown>;

export type OverlayComparison = "same" | "different" | "unreadable";

const VALUES_KEY = "componentValues";

function isObject(value: unknown): value is OverlayFeatures {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function featuresOf(text: string | undefined): OverlayFeatures | null {
  if (text === undefined) {
    return null;
  }
  try {
    const overlay: unknown = JSON.parse(text);
    if (!isObject(overlay)) {
      return null;
    }
    const features = overlay["features"];
    if (features === undefined) {
      return {};
    }
    return isObject(features) ? features : null;
  } catch (error) {
    if (error instanceof SyntaxError) {
      return null;
    }
    throw error;
  }
}

function parseObject(text: string | undefined): OverlayFeatures | undefined {
  if (text === undefined) {
    return undefined;
  }
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as OverlayFeatures)
      : undefined;
  } catch (error) {
    if (error instanceof SyntaxError) {
      return undefined;
    }
    throw error;
  }
}

function outsideValues(overlay: OverlayFeatures): OverlayFeatures {
  return Object.fromEntries(
    Object.entries(overlay).filter(([key]) => key !== VALUES_KEY),
  );
}

export function compareOutsideValues(
  before: string | undefined,
  after: string | undefined,
): OverlayComparison {
  const base = parseObject(before);
  const head = parseObject(after);
  if (base === undefined || head === undefined) {
    return "unreadable";
  }
  return isDeepStrictEqual(outsideValues(base), outsideValues(head))
    ? "same"
    : "different";
}
