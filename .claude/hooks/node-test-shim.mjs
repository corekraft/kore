import { onTestFinished, test as vitestTest } from "vitest";

export function test(name, body, timeout) {
  vitestTest(
    name,
    () => body({ after: (cleanup) => onTestFinished(cleanup) }),
    timeout,
  );
}

export default test;
