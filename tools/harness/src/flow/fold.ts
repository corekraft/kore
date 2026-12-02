// Least and greatest of a sequence of numbers, folded in a loop. Math.min(...x) and
// Math.max(...x) pass every element as an argument, and V8 overflows the call stack
// at about 125k of them, so event-sized arrays cannot be spread into either.

/** The least of the numbers; Infinity for none, as Math.min() gives with no arguments. NaN propagates. */
export function minOf(values: Iterable<number>): number {
  let least = Infinity;
  for (const value of values) {
    least = Math.min(least, value);
  }
  return least;
}

/** The greatest of the numbers; -Infinity for none, as Math.max() gives with no arguments. NaN propagates. */
export function maxOf(values: Iterable<number>): number {
  let greatest = -Infinity;
  for (const value of values) {
    greatest = Math.max(greatest, value);
  }
  return greatest;
}
