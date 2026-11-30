/** The most characters of a line the log names; a longer line is cut, and the note says how many were cut. */
const MAX_NOTE_LENGTH = 200;

/** The names that make a value a secret: a token, a password, a key or a credential. */
const SECRET_NAME =
  "(?:token|secret|passw(?:or)?d|credential|api[_-]?key|private[_-]?key|authorization|cookie)";

/** A JSON key with a secret name, and its quoted value, which may hold escaped quotes. */
const JSON_SECRET_VALUE = new RegExp(
  `("[^"]*${SECRET_NAME}[^"]*"\\s*:\\s*)"(?:[^"\\\\]|\\\\.)*"`,
  "gi",
);

/** A key=value or key: value pair whose key has a secret name. */
const PAIR_SECRET_VALUE = new RegExp(
  `(\\b[\\w.-]*${SECRET_NAME}[\\w.-]*\\s*[=:]\\s*)[^\\s"]+`,
  "gi",
);

/** A token by its shape: GitHub, OpenAI-style, Slack and AWS access keys. */
const TOKEN_SHAPE =
  /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9_-]{16,}|xox[abprs]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16})\b/g;

/** A bearer credential after its scheme word. */
const BEARER = /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi;

/** A run of forty or more token characters with no break, which may be a secret of any other shape. */
const LONG_RUN = /[A-Za-z0-9_+-]{40,}/g;

/** Replaces each value that looks like a secret, before the line is cut, so no part of one is named. */
function redact(line: string): string {
  return line
    .replace(JSON_SECRET_VALUE, '$1"[redacted]"')
    .replace(PAIR_SECRET_VALUE, "$1[redacted]")
    .replace(TOKEN_SHAPE, "[redacted]")
    .replace(BEARER, "Bearer [redacted]")
    .replace(LONG_RUN, "[redacted]");
}

/**
 * What the log says of a line hc printed that is no event (ledger watch): the line with each value that looks
 * like a secret redacted, cut to 200 characters with the count of what was cut, and quoted as a JSON string, so
 * a control character or a line break stays on one log line. The line itself is never written in full.
 */
export function noteForLine(line: string): string {
  const safe = redact(line);
  const cut =
    safe.length > MAX_NOTE_LENGTH
      ? `${safe.slice(0, MAX_NOTE_LENGTH)}… (${safe.length - MAX_NOTE_LENGTH} more characters)`
      : safe;
  return JSON.stringify(cut);
}
