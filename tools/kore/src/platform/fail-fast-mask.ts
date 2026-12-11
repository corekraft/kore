import { isSensitiveName, redactionMarker } from "../runtime/index.js";

const urlPassword = /(\b[a-z][a-z0-9+.-]*:\/\/)[^\s/@]*:[^\s/@]+@/gi;
const emailAddress = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const credential =
  /\b(Bearer|Basic) (?=[A-Za-z0-9._~+/=-]*[0-9._~+/=-])[A-Za-z0-9._~+/=-]{8,}/gi;
const keyPrefix = /(["']?)([A-Za-z0-9_.-]+)\1(\s*[=:]\s*)/g;
const valueToken = /"[^"]*"|'[^']*'|[^\s"',;&}]+/y;

function maskKeyedValues(line: string): string {
  keyPrefix.lastIndex = 0;
  let masked = "";
  let copied = 0;
  for (
    let found = keyPrefix.exec(line);
    found !== null;
    found = keyPrefix.exec(line)
  ) {
    if (!isSensitiveName(found[2]!)) {
      continue;
    }
    const start = found.index + found[0].length;
    valueToken.lastIndex = start;
    const token = valueToken.exec(line);
    if (token === null) {
      continue;
    }
    const wrap = /^["']/.test(token[0]) ? token[0][0] : "";
    masked += `${line.slice(copied, start)}${wrap}${redactionMarker}${wrap}`;
    copied = start + token[0].length;
    keyPrefix.lastIndex = copied;
  }
  return masked + line.slice(copied);
}

function maskLine(line: string): string {
  return maskKeyedValues(
    line
      .replace(urlPassword, `$1${redactionMarker}@`)
      .replace(emailAddress, redactionMarker)
      .replace(
        credential,
        (_match, scheme: string) => `${scheme} ${redactionMarker}`,
      ),
  );
}

export function maskLogText(text: string): string {
  return text.split("\n").map(maskLine).join("\n");
}
