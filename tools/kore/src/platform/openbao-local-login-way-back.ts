import { reasonOf, type ProofCalls } from "./openbao-local-login-calls.js";
import { claimedVolumes } from "./openbao-local-login-cleanup.js";
import {
  proofContext,
  proofNamespace,
  proofRelease,
} from "./openbao-local-login-names.js";

export class WayBack {
  private readonly removed: string[] = [];
  private readonly problems: string[] = [];

  constructor(private readonly print: (line: string) => void) {}

  note(line: string): void {
    this.print(`step 8 way-back: ${line}`);
  }

  report(problem: string): void {
    this.problems.push(problem);
    this.note(problem);
  }

  async attempt(label: string, action: () => Promise<void>): Promise<boolean> {
    try {
      await action();
      return true;
    } catch (error) {
      this.report(`${label} failed, ${reasonOf(error)}`);
      return false;
    }
  }

  async undo(label: string, action: () => Promise<void>): Promise<boolean> {
    const done = await this.attempt(label, action);
    if (done) {
      this.removed.push(label);
    }
    return done;
  }

  finish(started: boolean): void {
    if (started && this.removed.length > 0) {
      this.print(`step 8 way-back: removed ${this.removed.join(", ")}`);
    }
    if (this.problems.length > 0) {
      throw new Error(`The way back failed: ${this.problems.join("; ")}`);
    }
  }
}

export async function keepClaimed(
  way: WayBack,
  calls: ProofCalls,
): Promise<void> {
  way.note(
    `release ${proofRelease} stays in namespace ${proofNamespace} of ${proofContext}`,
  );
  way.note(`namespace ${proofNamespace} stays in ${proofContext}`);
  let volumes: string[] = [];
  await way.attempt(
    `listing the volumes of the claims in namespace ${proofNamespace}`,
    async () => {
      volumes = await claimedVolumes(calls);
    },
  );
  for (const name of volumes) {
    way.note(
      `volume ${name} stays; its claim is in namespace ${proofNamespace}`,
    );
  }
}
