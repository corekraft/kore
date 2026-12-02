const FORMS = [
  /\bfrom\s*["']([^"']+)["']/g,
  /\bimport\s*["']([^"']+)["']/g,
  /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
  /\brequire\s*\(\s*["']([^"']+)["']\s*\)/g,
  /\b__require\s*\(\s*["']([^"']+)["']\s*\)/g,
];

export function importSpecifiers(code: string): string[] {
  return FORMS.flatMap((form) =>
    [...code.matchAll(form)].map((m) => m[1] ?? ""),
  );
}

export function hasNonLiteralLoad(code: string): boolean {
  return /\b(?:import|require|__require)\s*\(\s*[^"'\s)]/.test(code);
}
