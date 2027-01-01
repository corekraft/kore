import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { findRoot } from "./index.js";

export const record =
  "docs/domains/agent-runtime/decisions/0368-kore-installs-agent-substrate-from-unchanged-copies-of-its-upstream-files.md";
export const template =
  "docs/domains/agent-runtime/decisions/0377-agent-runtime-gives-its-agent-sandboxes-one-worker-and-one-actor-template-that-git-renders.md";
export const notice = "infra/charts/platform-substrate/NOTICE";
export const ownerYes =
  "only after the owner's yes that names that sandbox, through owner-main";
export const withWork = [
  "No source shows whether a sandbox holds work, so a missing sign-in mark does not show that a sandbox is free.",
  "Each agent sandbox counts as one with work until its holder confirms in a comment on the ticket of the request that it has none.",
  "The holder writes the confirmation as a comment on the ticket of the request. The comment names the session that writes it. A holder that is a person writes there that they are the holder, and gives no name. A message, or a copy of it by another session, is no confirmation.",
  "Work is one of these three things:",
  "a ticket that runs",
  "a result that the relay has not yet taken and stored outside the sandbox",
  "a file that the holder still needs",
  "The record names the holder: the person or the session for whom somebody started the sandbox.",
  "Nobody confirms for another holder.",
  "A sandbox also counts as one with work when its record names no holder, its holder no longer exists or no answer comes.",
  "The confirmation names the exact sandbox and the time.",
  "It says that the sandbox holds none of the three things.",
  "A holder that is a session looks at the three things before it writes.",
  '"Probably empty" is no confirmation.',
  "The confirmation counts only for the state at its time.",
  "A sandbox that somebody used after that time needs a new one.",
  "A sandbox with a sign-in mark always needs the owner's yes, also when its holder says that it has no work.",
  "A record or a mark that you cannot read counts as a sign-in mark.",
  'A yes for a group or for "all old ones" is no yes.',
];
export const serviceEnds = [
  "An end by the service is different. It asks nobody, and the rules for a delete do not stop it.",
  "It is idle too long: 2 hours without the sign-in mark, 24 hours with it.",
  "It reaches its last end: 24 hours after its start without the mark, 168 hours with it.",
  "It has the mark and has no sign-in 24 hours after its start.",
  "It is lost. Or it has the mark, and it crashed or Substrate suspended it.",
  "`main` has no archive adapter.",
  "So at an end by time, the service deletes a marked sandbox with no archive. Its work is lost.",
  "A sandbox without the mark stays.",
  "The service deletes a lost sandbox at once, with no archive.",
  "It does the same with a marked one that crashed or that Substrate suspended.",
  "Nobody uses an end by the service to get round the rules for a delete.",
  "For a sandbox with work, two more things are necessary. Its holder knows the end time.",
  "The holder also has the result outside the sandbox, or gives it up in a comment on the ticket of the request.",
];

export async function part(
  file: string,
  from: string,
  to: string,
): Promise<string> {
  const text = (await readFile(join(await findRoot(), file), "utf8")).replace(
    /\s+/g,
    " ",
  );
  const start = text.indexOf(from);
  const end = text.indexOf(to, start);
  if (start < 0 || end < 0) {
    throw new Error(
      `${file} has no part from "${from}" to "${to}". Restore that text, or change this spec with it.`,
    );
  }
  return text.slice(start, end);
}

export const listStep = () =>
  part(
    record,
    "A change of the sandbox image has these steps",
    "2. Read the three sources of step 1",
  );
export const rebuild = () =>
  part(
    record,
    "No command lists the atespaces before step 4",
    "2. In `infra/environments/<environment>/values/platform-substrate.yaml`",
  );
export const removal = () =>
  part(
    notice,
    "To remove the component, do these steps",
    "If a command fails or a check is not true, stop at that step. The deletion of the pools",
  );
export const warning = () =>
  part(notice, "While ", "To free the space of /var/lib/ate");
export const freeSpace = () =>
  part(notice, "To free the space of /var/lib/ate", "To rebuild after");
export const recordTitle =
  "Kore installs Agent Substrate from unchanged copies of its upstream files";
