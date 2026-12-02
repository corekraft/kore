const reference = /\b(?:image|package):[ \t]*["']?([^"'\s,}#]+)/g;

export function manifestImages(manifests: string): string[] {
  const refs = [...manifests.matchAll(reference)]
    .map((match) => match[1]!)
    .filter((ref) => !ref.includes("{{"));
  return [...new Set(refs)];
}
