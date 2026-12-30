import { removeAccount, type ProofCalls } from "./openbao-local-login-calls.js";
import {
  loginAccount,
  loginMount,
  loginRole,
  sealNode,
  sealPath,
} from "./openbao-local-login-names.js";
import { keepClaimed, WayBack } from "./openbao-local-login-way-back.js";
import type { StateFiles } from "./openbao-local-login-state.js";

export interface EndingFacts {
  print: (line: string) => void;
  calls: ProofCalls;
  files: StateFiles;
  stateDirectory: string;
  applied: boolean;
  started: boolean;
  opened: boolean;
  created: boolean;
  sealKept: boolean;
  accountOpen: boolean;
  mountRemoved: boolean;
}

export async function endRun(facts: EndingFacts): Promise<void> {
  const way = new WayBack(facts.print);
  if (facts.accountOpen) {
    await way.undo(`service account ${loginAccount}`, () =>
      removeAccount(facts.calls),
    );
  }
  if (facts.created) {
    await keepClaimed(way, facts.calls);
    if (!facts.mountRemoved) {
      way.note(
        `login mount ${loginMount} stays on the server, with its role ${loginRole}`,
      );
    }
  }
  if (facts.sealKept) {
    way.note(`seal key ${sealPath} on ${sealNode} stays`);
  }
  if (facts.opened) {
    await endStateDirectory(way, facts);
  }
  way.finish(facts.started);
}

async function endStateDirectory(
  way: WayBack,
  facts: EndingFacts,
): Promise<void> {
  const directory = facts.stateDirectory;
  if (facts.applied) {
    await way.undo("state directory", () => facts.files.remove(directory));
    return;
  }
  way.note(
    `state directory ${directory} stays, so the next run continues where this one stopped`,
  );
}
