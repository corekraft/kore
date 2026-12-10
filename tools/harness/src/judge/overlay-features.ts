export type OverlayFeatures = Record<string, unknown>;

export function featuresOf(text: string | undefined): OverlayFeatures | null {
  if (text === undefined) {
    return null;
  }
  try {
    const features = (JSON.parse(text) as { features?: unknown } | null)
      ?.features;
    if (features === undefined) {
      return {};
    }
    return typeof features === "object" &&
      features !== null &&
      !Array.isArray(features)
      ? (features as OverlayFeatures)
      : null;
  } catch (error) {
    if (error instanceof SyntaxError) {
      return null;
    }
    throw error;
  }
}
