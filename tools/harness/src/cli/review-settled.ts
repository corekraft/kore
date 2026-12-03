import { JudgeError } from "../judge/index.js";

export type Harness = (...args: string[]) => Promise<string>;

interface Settled {
  outcome: "done" | "blocked";
  summary?: string;
}

export interface SettledReads {
  wait(name: string): Promise<{ outcome: "done" | "blocked" }>;
  read(name: string): Promise<string>;
}

function textOf(name: string, waited: Settled): string {
  if (waited.summary === undefined) {
    throw new JudgeError(
      `The session ${name} settled without a report, so its text is not read. Rerun it; its last action must be \`node skills/bin/harness.mjs session report\`.`,
    );
  }
  return waited.summary;
}

export function settledReads(harness: Harness): SettledReads {
  const settled = new Map<string, Settled>();
  return {
    wait: async (name) => {
      const waited = JSON.parse(
        await harness("session", "wait", name, "--json"),
      ) as Settled;
      settled.set(name, waited);
      return { outcome: waited.outcome };
    },
    read: async (name) => {
      const waited = settled.get(name);
      if (waited === undefined) {
        throw new JudgeError(
          `The session ${name} has not settled, so its text is not read. Wait for it first with \`harness session wait ${name}\`.`,
        );
      }
      return textOf(name, waited);
    },
  };
}
