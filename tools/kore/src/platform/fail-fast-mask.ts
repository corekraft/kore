import { isSensitiveName, redactionMarker } from "../runtime/index.js";

const urlPassword = /(\b[a-z][a-z0-9+.-]*:\/\/)[^\s/@]*:[^\s/@]+@/gi;
const emailAddress = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const credential =
  /\b(Bearer|Basic) (?=[A-Za-z0-9._~+/=-]*[0-9._~+/=-])[A-Za-z0-9._~+/=-]{8,}/gi;
const keyedValue =
  /(["']?)([A-Za-z0-9_.-]+)\1(\s*[=:]\s*)("[^"]*"|'[^']*'|[^\s"',;&}]+)/g;

function maskKeyedValue(
  _match: string,
  quote: string,
  key: string,
  separator: string,
  value: string,
): string {
  if (!isSensitiveName(key)) {
    return `${quote}${key}${quote}${separator}${value.replace(keyedValue, maskKeyedValue)}`;
  }
  const wrap = value.startsWith('"') || value.startsWith("'") ? value[0] : "";
  return `${quote}${key}${quote}${separator}${wrap}${redactionMarker}${wrap}`;
}

function maskLine(line: string): string {
  return line
    .replace(urlPassword, `$1${redactionMarker}@`)
    .replace(emailAddress, redactionMarker)
    .replace(
      credential,
      (_match, scheme: string) => `${scheme} ${redactionMarker}`,
    )
    .replace(keyedValue, maskKeyedValue);
}

export function maskLogText(text: string): string {
  return text.split("\n").map(maskLine).join("\n");
}
