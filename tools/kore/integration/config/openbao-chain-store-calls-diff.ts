export function callDifference(
  expected: readonly string[],
  actual: readonly string[],
): string[] {
  const rest = Array.from({ length: expected.length + 1 }, () =>
    Array.from({ length: actual.length + 1 }, () => 0),
  );
  for (let i = expected.length - 1; i >= 0; i--) {
    for (let j = actual.length - 1; j >= 0; j--) {
      rest[i]![j] =
        expected[i] === actual[j]
          ? rest[i + 1]![j + 1]! + 1
          : Math.max(rest[i + 1]![j]!, rest[i]![j + 1]!);
    }
  }
  const lines: string[] = [];
  let i = 0;
  let j = 0;
  while (i < expected.length && j < actual.length) {
    if (expected[i] === actual[j]) {
      i++;
      j++;
    } else if (rest[i + 1]![j]! >= rest[i]![j + 1]!) {
      lines.push(`- ${expected[i]}`);
      i++;
    } else {
      lines.push(`+ ${actual[j]}`);
      j++;
    }
  }
  for (; i < expected.length; i++) {
    lines.push(`- ${expected[i]}`);
  }
  for (; j < actual.length; j++) {
    lines.push(`+ ${actual[j]}`);
  }
  return lines;
}
