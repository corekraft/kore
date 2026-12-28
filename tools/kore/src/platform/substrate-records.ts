export interface RecordFacts {
  id: string;
  state: string;
  runState: string | undefined;
  signIn: boolean;
}

export function parseRecordFacts(text: string, file: string): RecordFacts {
  let parsed: {
    state?: unknown;
    runState?: unknown;
    spec?: { signIn?: unknown };
  };
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error(
      `The record file ${file} is not JSON (${String(error)}). The start counts it as not true. Read the record with the service's own logs, and do not edit it by hand.`,
    );
  }
  const signIn = parsed.spec?.signIn ?? false;
  if (typeof signIn !== "boolean") {
    throw new Error(
      `The record file ${file} has spec.signIn ${JSON.stringify(signIn)}, which is not true or false. The start counts it as not true.`,
    );
  }
  if (typeof parsed.state !== "string") {
    throw new Error(
      `The record file ${file} has no state text. The start counts it as not true.`,
    );
  }
  return {
    id: file.replace(/\.json$/, ""),
    state: parsed.state,
    runState: typeof parsed.runState === "string" ? parsed.runState : undefined,
    signIn,
  };
}

export function noSignIn(records: readonly RecordFacts[]): boolean {
  return !records.some((record) => record.state !== "GONE" && record.signIn);
}

export function noneSuspended(records: readonly RecordFacts[]): boolean {
  return !records.some(
    (record) => record.state !== "GONE" && record.runState === "SUSPENDED",
  );
}

export function noUnrecordedActor(
  actors: readonly string[],
  records: readonly RecordFacts[],
): boolean {
  const recorded = new Set(records.map((record) => record.id));
  return actors.every((actor) => recorded.has(actor));
}
