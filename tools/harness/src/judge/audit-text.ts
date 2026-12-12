const LEDGER_TEXT = 400;

const moreOf = (left: number, separator: string) =>
  left === 0 ? "" : `${separator}and ${left} more`;

export function fitted(items: readonly string[], separator: string): string {
  for (let kept = items.length; ; kept -= 1) {
    const text = `${items.slice(0, kept).join(separator)}${moreOf(items.length - kept, separator)}`;
    if (text.length <= LEDGER_TEXT || kept === 0) {
      return text;
    }
  }
}
