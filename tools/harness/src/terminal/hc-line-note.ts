const MAX_NOTE_LENGTH = 200;

const SECRET_NAME =
  "(?:token|secret|passw(?:or)?d|credential|api[_-]?key|private[_-]?key|authorization|cookie)";

const JSON_SECRET_VALUE = new RegExp(
  `("[^"]*${SECRET_NAME}[^"]*"\\s*:\\s*)"(?:[^"\\\\]|\\\\.)*"`,
  "gi",
);

const PAIR_SECRET_VALUE = new RegExp(
  `(\\b[\\w.-]*${SECRET_NAME}[\\w.-]*\\s*[=:]\\s*)[^\\s"]+`,
  "gi",
);

const TOKEN_SHAPE =
  /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9_-]{16,}|xox[abprs]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16})\b/g;

const BEARER = /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi;

const LONG_RUN = /[A-Za-z0-9_+-]{40,}/g;

function redact(line: string): string {
  return line
    .replace(JSON_SECRET_VALUE, '$1"[redacted]"')
    .replace(PAIR_SECRET_VALUE, "$1[redacted]")
    .replace(TOKEN_SHAPE, "[redacted]")
    .replace(BEARER, "Bearer [redacted]")
    .replace(LONG_RUN, "[redacted]");
}

export function noteForLine(line: string): string {
  const safe = redact(line);
  const cut =
    safe.length > MAX_NOTE_LENGTH
      ? `${safe.slice(0, MAX_NOTE_LENGTH)}… (${safe.length - MAX_NOTE_LENGTH} more characters)`
      : safe;
  return JSON.stringify(cut);
}
