import type { ApplicationImage } from "../config/index.js";

export function mergeApplicationImages(
  current: readonly ApplicationImage[],
  locked: readonly ApplicationImage[],
): ApplicationImage[] {
  const images = [...current];
  for (const entry of locked) {
    const existing = images.find((image) => image.service === entry.service);
    if (existing === undefined) {
      images.push({ ...entry, digests: [...new Set(entry.digests)] });
    } else {
      images.splice(images.indexOf(existing), 1, {
        ...existing,
        digests: [...new Set([...existing.digests, ...entry.digests])],
      });
    }
  }
  return images;
}
