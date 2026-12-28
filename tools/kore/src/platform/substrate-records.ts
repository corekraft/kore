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
      `The record file ${file} is not JSON (${String(error)}). Read the record with the service's own logs, with kubectl logs deployment/agent-runtime, and do not edit it by hand. Then run kore platform up --environment local again.`,
    );
  }
  const signIn = parsed.spec?.signIn ?? false;
  if (typeof signIn !== "boolean") {
    throw new Error(
      `The record file ${file} has spec.signIn ${JSON.stringify(signIn)}, which is not true or false. Read the record with kubectl logs deployment/agent-runtime, and do not edit it by hand. Then run kore platform up --environment local again.`,
    );
  }
  if (typeof parsed.state !== "string") {
    throw new Error(
      `The record file ${file} has no state text. Read the record with kubectl logs deployment/agent-runtime, and do not edit it by hand. Then run kore platform up --environment local again.`,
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

export function noMoreActorsThanRecords(
  actorCount: number,
  records: readonly RecordFacts[],
): boolean {
  const live = records.filter((record) => record.state !== "GONE").length;
  return actorCount <= live;
}
