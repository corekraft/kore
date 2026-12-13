export interface ImageVisibility {
  visibility?: "public";
}

export function visibilityOf(
  visibility: unknown,
  name: unknown,
  at: string,
  problems: string[],
): ImageVisibility {
  if (visibility === "public") {
    return { visibility: "public" };
  }
  if (visibility !== undefined) {
    const label = typeof name === "string" ? ` image "${name}"` : "";
    problems.push(
      `${at}${label} visibility ${JSON.stringify(visibility)} is not supported; set it to "public", or remove it to keep the image private`,
    );
  }
  return {};
}
