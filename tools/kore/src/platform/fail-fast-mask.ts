import { isSensitiveName, redactionMarker } from "../runtime/index.js";

const urlPassword = /(\b[a-z][a-z0-9+.-]*:\/\/)[^\s/@]*:[^\s/@]+@/gi;
const emailAddress = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const credential =
  /\b(Bearer|Basic) (?=[A-Za-z0-9._~+/=-]*[0-9._~+/=-])[A-Za-z0-9._~+/=-]{8,}/gi;
const keyPrefix = /(["']?)([A-Za-z0-9_.-]+)\1(\s*[=:]\s*)/g;
const valueToken = /"[^"]*"|'[^']*'|[^\s"',;&}]+/y;

function maskKeyedValues(line: string): string {
  const keys = new RegExp(keyPrefix.source, "g");
  const values = new RegExp(valueToken.source, "y");
  let masked = "";
  let copied = 0;
  for (let found = keys.exec(line); found !== null; found = keys.exec(line)) {
    if (!isSensitiveName(found[2]!)) {
      continue;
    }
    const start = found.index + found[0].length;
    values.lastIndex = start;
    const token = values.exec(line);
    if (token === null) {
      continue;
    }
    const wrap = /^["']/.test(token[0]) ? token[0][0] : "";
    masked += `${line.slice(copied, start)}${wrap}${redactionMarker}${wrap}`;
    copied = start + token[0].length;
    keys.lastIndex = copied;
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
