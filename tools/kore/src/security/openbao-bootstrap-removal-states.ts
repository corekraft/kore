export type States = Map<string, string>;

export function parseStates(stdout: string): States {
  const states: States = new Map();
  for (const line of stdout.split("\n")) {
    const separator = line.indexOf("=");
    if (separator > 0) {
      states.set(line.slice(0, separator), line.slice(separator + 1).trim());
    }
  }
  return states;
}

export function stateOf(states: States, key: string): string | undefined {
  const value = states.get(key);
  return value === undefined || value === "" ? undefined : value;
}

export function isDenied(message: string | undefined): boolean {
  return (
    message !== undefined &&
    /Code: 403/.test(message) &&
    /permission denied/.test(message)
  );
}

export function noAnswer(what: string): Error {
  return new Error(
    `${what} gave no answer, so it is not a proof. Nothing is reported as removed. Run the removal again, then check ${what} in OpenBao.`,
  );
}

export function notAProof(what: string, message: string | undefined): Error {
  return new Error(
    `${what} is not a proof, so nothing is reported as removed: ${message ?? "no message"}. Fix the cause, then run the removal again.`,
  );
}
