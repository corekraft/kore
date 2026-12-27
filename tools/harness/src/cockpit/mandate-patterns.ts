export const MANDATE_PATTERNS: [string, RegExp][] = [
  ["^unknown$", /^unknown$/u],
  ["^(none|unknown)$", /^(none|unknown)$/u],
  [
    "^(\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(\\.\\d+)?Z|none|unknown)$",
    /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z|none|unknown)$/u,
  ],
  ["^([0-9a-f]{40}|unknown)$", /^([0-9a-f]{40}|unknown)$/u],
];
