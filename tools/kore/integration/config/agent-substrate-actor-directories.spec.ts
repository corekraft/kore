import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const record =
  "docs/domains/agent-runtime/decisions/0368-kore-installs-agent-substrate-from-unchanged-copies-of-its-upstream-files.md";
const template =
  "docs/domains/agent-runtime/decisions/0377-agent-runtime-gives-its-agent-sandboxes-one-worker-and-one-actor-template-that-git-renders.md";
const notice = "infra/charts/platform-substrate/NOTICE";
const ownerYes = "only after the owner's yes that names that sandbox, through owner-main";
const withWork = [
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
const serviceEnds = [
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

async function part(file: string, from: string, to: string): Promise<string> {
  const text = (await readFile(join(await findRoot(), file), "utf8")).replace(/\s+/g, " ");
  const start = text.indexOf(from);
  const end = text.indexOf(to, start);
  if (start < 0 || end < 0) {
    throw new Error(`${file} has no part from "${from}" to "${to}". Restore that text, or change this spec with it.`);
  }
  return text.slice(start, end);
}

const listStep = () => part(record, "A change of the sandbox image has these steps", "2. Read the three sources of step 1");
const rebuild = () => part(record, "No command lists the atespaces before step 4", "2. In `infra/environments/<environment>/values/platform-substrate.yaml`");
const removal = () => part(notice, "To remove the component, do these steps", "If a command fails or a check is not true, stop at that step. The deletion of the pools");
const warning = () => part(notice, "While ", "To free the space of /var/lib/ate");
const freeSpace = () => part(notice, "To free the space of /var/lib/ate", "To rebuild after");
const recordTitle = "Kore installs Agent Substrate from unchanged copies of its upstream files";

test("the list step counts the names in the directories before the delete, and matches none", async () => {
  const step = await listStep();

  expect(step).toContain("`/var/lib/ate/actors` has more names, counted over all nodes, than there are records.");
  expect(step).toContain("`/var/lib/ate/snapshots` has more names, counted over all nodes, than there are records.");
  expect(step).not.toContain("A name in a directory matches no record");
  expect(step).toContain("The list of a holder and the records of that holder differ.");
});

test("after the delete by the API, a name left in a directory stops the step and nobody removes it", async () => {
  const step = await listStep();

  expect(step.indexOf("Then each holder deletes its own sandboxes")).toBeLessThan(
    step.indexOf("Go on only when both directories are empty on each node"),
  );
  expect(step).toContain("If a name stays there, stop and ask agent-runtime. Nobody removes it by hand.");
});

test("the rebuild puts each directory name in its request, and the decision accepts exactly those names", async () => {
  const guard = await rebuild();

  expect(guard).toContain("A directory of an actor on a node that the list does not name stops the rebuild");
  expect(guard).toContain("Do not use its two count rules.");
  expect(guard).toContain("So the request gives each record and each name that you found in the directories.");
  expect(guard).toContain("The decision accepts exactly those names.");
  expect(guard).toContain("Read the sources again directly before step 1");
  expect(guard).toContain("If they show a sandbox or a directory name that the request does not give, stop.");
});

test("a sandbox with a sign-in or with work goes only after the owner's yes, in all three cases", async () => {
  expect(await listStep()).toContain(`Delete a sandbox with a sign-in or work, or in doubt, ${ownerYes}`);
  expect(await rebuild()).toContain(`A sandbox with a sign-in or work, or in doubt, goes ${ownerYes}`);
  expect(await removal()).toContain(`Delete a sandbox with a sign-in or work, or in doubt, ${ownerYes}`);
});

test("that yes stands before the first step that can remove actor state, the worker pools included", async () => {
  expect(await listStep()).toContain("That yes stands before the first command that can remove actor state, also before a worker pool goes.");
  expect(await rebuild()).toContain("That yes stands before you delete a worker pool in step 1");
});

test("a sandbox with work is guarded like one with a sign-in, a throwaway local cluster included", async () => {
  const guard = await rebuild();

  expect(guard).toContain("Tell the holder of each agent sandbox with a sign-in or work first.");
  expect(guard).toContain("hold stored data, or an agent sandbox with a sign-in or work.");
  expect(guard).toContain("On a throwaway local cluster with no agent sandbox that has a sign-in or work, no decision is necessary.");
  expect(guard).toContain("Treat a sandbox with no record as one with a sign-in or work.");
  expect(await warning()).toContain("While an agent sandbox with a sign-in or work runs, change no worker pool");
});

test("the record says that the owner's yes refines the money record, who decided it and why", async () => {
  const head = await part(record, "Refines:", "## Decision");

  expect(head).toContain("0222-the-owner-keeps-only-money.md), for the delete of an agent sandbox with a sign-in or work");
  expect(head).toContain("Owner-main decided on 2026-12-24 that this delete needs the owner's yes.");
  expect(head).toContain("Nobody can bring back a sign-in or lost work.");
});

test("the template record names the same consenter for that list", async () => {
  const conditions = await part(template, "Its conditions are:", "The golden digest of the new template");

  expect(conditions).toContain("For each sandbox with a sign-in or work, or in doubt, on that list, the decision is the owner's yes that names it, through owner-main.");
});

test("no source shows work, so a sandbox is free only after its holder confirms it on the ticket", async () => {
  const step = await listStep();

  expect(withWork.filter((sentence) => !step.includes(sentence))).toEqual([]);
  expect(await rebuild()).toContain("The rules of that step for work, for the holder's confirmation and for the sign-in mark apply here, too.");
});

test("the chart NOTICE calls the user of a sandbox its holder, and never its owner", async () => {
  const chart = await warning();

  expect(chart).toContain("Its holder must sign in again");
  expect(chart).toContain("So first tell the holder of each such sandbox.");
  expect(await part(notice, "While ", "To rebuild after")).not.toMatch(/\b(its owner|owner of)\b/i);
});

test("an end by the service is told apart from a delete, with what is lost, and is no way round the yes", async () => {
  const step = await listStep();

  expect(step).toContain("A delete by a person or a session has these rules.");
  expect(serviceEnds.filter((sentence) => !step.includes(sentence))).toEqual([]);
  expect(step).not.toContain("Or wait until the service ends each sandbox");
});

test("a person or a session waits for the time end of a sandbox with work only after the owner's yes", async () => {
  const step = await listStep();

  expect(step).toContain(
    "As a step of this procedure, you can wait for the time end of a sandbox with a sign-in or work, or in doubt, only after the owner's yes that names that sandbox, through owner-main.",
  );
  expect(step).toContain("The service itself ends a sandbox at its time and asks nobody.");
});

test("the image change has one consenter for a sandbox with a sign-in, work or doubt", async () => {
  const steps = await part(record, "A change of the sandbox image has these steps", "3. Record the golden digest");
  const afterTheGeneralWay = steps.split("names for destruction of data.").slice(1);

  expect(afterTheGeneralWay).toHaveLength(3);
  expect(
    afterTheGeneralWay.filter(
      (after) => !after.trimStart().startsWith("For a sandbox with a sign-in or work, or in doubt, that is the owner, through owner-main."),
    ),
  ).toEqual([]);
});

test("the record says that its exception makes the money limit stricter, as the principle permits", async () => {
  expect(await part(record, "Refines:", "## Decision")).toContain(
    "This is the recorded exception that is stricter, as [Agents have full autonomy, except for money](../../../principles/safety/agents-have-autonomy-except-for-money.md) permits: an agent can make the limit stricter.",
  );
});

test("the principle page names the stricter exception and links the record that holds it", async () => {
  expect(await part("docs/principles/safety/agents-have-autonomy-except-for-money.md", "Each gate applies", "**The limit is money.**")).toContain(
    "gives it. One recorded exception is stricter: a person or an agent deletes an agent sandbox with a sign-in or work, or in doubt, only after the owner's yes. See [Kore installs Agent Substrate from unchanged copies of its upstream files](../../domains/agent-runtime/decisions/0368-kore-installs-agent-substrate-from-unchanged-copies-of-its-upstream-files.md).",
  );
});

test("a yes exists only as a comment that owner-main writes on the ticket, with no private content", async () => {
  const recordOfTheYes =
    "Owner-main records each yes as a comment on the ticket of the request, before the delete. The comment gives the owner's yes in the owner's words, the sandbox id and the time of the yes. It gives no name, no mail address and nothing of what is in the sandbox. Without this comment there is no yes, and a comment of another session is none.";

  expect(await listStep()).toContain(recordOfTheYes);
  expect(await rebuild()).toContain("Record each yes as that step says.");
});

test("the list of principles names the stricter exception beside the money limit", async () => {
  expect(await part("docs/principles/README.md", "[Agents have full autonomy, except for money]", "[Record each significant change")).toContain(
    "An agent asks the owner only before an action that adds cost. One recorded exception is stricter: the delete of an agent sandbox with a sign-in or work, or in doubt, also needs the owner's yes.",
  );
});

test("the yes has a request in a ticket to stand on, with no private content", async () => {
  expect(await listStep()).toContain(
    "Then write a request with the list in a ticket, before you ask the holders to confirm. It gives each sandbox by its id, with its holder and what you know is in it. It gives the time of the list. Each holder confirms in a comment there. The request and its comments give no private content, because the repository is public. A delete ends the sign-in,",
  );
});

test("the idle end of a marked sandbox is 24 hours with no work, as its record counts work", async () => {
  const title =
    "The Claude sign-in that the owner makes in an agent sandbox is a recorded exception to no token enters an agent sandbox";
  const link = `[${title}](0353-the-claude-sign-in-that-the-owner-makes-in-an-agent-sandbox-is-a-recorded-exception-to-no-token-enters-an-agent-sandbox.md)`;
  const step = await listStep();

  expect(step).toContain(
    `The idle end of a marked sandbox comes after 24 hours with no work. The record ${link} says what counts as work. If nothing that counts happens, the sandbox ends 24 hours after its start.`,
  );
  expect(step).not.toMatch(/8519|ticket given/);
});

test("no sentence asks a sandbox to push, because no sandbox can", async () => {
  const texts = [
    await part(record, "Refines:", "## Alternatives"),
    await part(notice, "While ", "A second run can follow"),
  ];

  for (const text of texts) {
    expect(text).not.toMatch(/nobody pushed|not pushed|did not push|git status/);
  }
});

test("the removal leaves no name in a directory for a person to delete", async () => {
  expect(await removal()).toContain("Nobody removes a name in those directories by hand.");
});

test("the chart NOTICE points to the list-and-delete step before any delete or worker pool change", async () => {
  expect(await warning()).toContain(
    `Before you delete an agent sandbox or its state, scale a worker pool to 0 or remove one, do the list-and-delete step of the record "${recordTitle}", in ${record}. It says what work is, what the holder confirms, when the owner's yes is necessary and when the service ends a sandbox by itself. Without that step, delete nothing and scale no worker pool to 0. Make no pull request of that step for a delete or a scale, because they change no image and open no writes. The rebuild in the record, and the steps below to free the space and to remove the component, say which parts of the step they use. In each of them, a sandbox with a sign-in or work, or in doubt, needs the owner's yes.`,
  );
});

test("the chart NOTICE copies no rule for work or for an end by the service", async () => {
  const chart = await part(notice, "While ", "A second run can follow");

  expect([...withWork, ...serviceEnds].filter((sentence) => chart.includes(sentence))).toEqual([]);
  expect(chart).not.toMatch(/rules above|yes as above|Owner-main records each yes|request in a ticket/);
});

test("before the disk is freed, the record's list, request and yes come before the pools go to 0", async () => {
  expect(await freeSpace()).toContain(
    `Before step 2, use the list-and-delete step of the record "${recordTitle}" to turn the sandbox API off, to make the list, to write the request and to get each yes. Before the step turns the sandbox API off, write in a ticket whether it was on. That ticket gets the request. A second run does not write it again. Use the sources, the stop rules and the rules for a delete of the list-and-delete step. Do not use the two count rules. If the directories have more names than there are records, a name without a record counts as in doubt. Then the owner's yes gives each name of the request, too. Do not use the delete, the wait or the pull request of that step, because step 4 here deletes the actor state. The request gives each record and each name that you found in the directories. Each yes stands before step 2. Read the sources again directly before step 2. If they show a sandbox or a name that the request does not give, stop. 1. Save the replica counts.`,
  );
});

test("after the disk is freed, the sandbox API goes on again only if the ticket says that it was on", async () => {
  expect(await freeSpace()).toContain("--replicas=<count> Then turn the sandbox API on again, only if that ticket says that it was on.");
});

test("the removal of the component names the step of the record", async () => {
  expect(await removal()).toContain("The rules of the list-and-delete step of the record apply here.");
});

test("a second run of the removal goes on only with the recorded list and each yes that it needs", async () => {
  expect(await part(notice, "A second run can follow", "First delete each WorkerPool")).toContain(
    "Then do not make the list again. Keep the recorded list and each recorded yes of that run. If there is no recorded list, or if a yes that the list needs is missing, stop and ask agent-runtime.",
  );
});

test("the wait has the owner's yes as its scope first, and two more conditions for a sandbox with work", async () => {
  expect(await listStep()).toContain(
    "Nobody uses an end by the service to get round the rules for a delete. As a step of this procedure, you can wait for the time end of a sandbox with a sign-in or work, or in doubt, only after the owner's yes that names that sandbox, through owner-main. For a sandbox with work, two more things are necessary. Its holder knows the end time. The holder also has the result outside the sandbox, or gives it up in a comment on the ticket of the request. The service itself ends a sandbox at its time and asks nobody.",
  );
});

test("a delete that the service refuses for want of an archive adapter stops the step", async () => {
  expect(await listStep()).toContain(
    "Neither answer is a failure. With no archive adapter, the service refuses the delete of a sandbox without the sign-in mark with 409 and the code `ARCHIVE_NOT_CONFIRMED`. Then stop and ask agent-runtime.",
  );
});

test("a holder that used a sandbox after its confirmation is asked again before the delete", async () => {
  expect(await listStep()).toContain(
    "Read the three sources again directly before the delete. If `lastActiveAt` of a record is after the confirmation of its holder, ask that holder again.",
  );
});

test("the step after the wait goes on only when no source shows a sandbox", async () => {
  expect(await listStep()).toContain(
    "the step goes on only when no source shows a sandbox. If one still shows a sandbox, stop and ask the one whom",
  );
});

test("each recorded decision of the image change says which list it is on", async () => {
  const steps = await part(record, "A change of the sandbox image has these steps", "3. Record the golden digest");

  expect(steps).toContain("a recorded decision on the exact list of the request.");
  expect(steps).toContain("First get a recorded decision on the sandboxes that the output names.");
  expect(steps).not.toContain("this exact list");
});

test("each consenter sentence of the image change covers a sandbox in doubt", async () => {
  const steps = await part(record, "A change of the sandbox image has these steps", "3. Record the golden digest");

  expect(steps.split("For each sandbox with a sign-in or work, or in doubt,")).toHaveLength(3);
  expect(steps).not.toMatch(/a sandbox with a sign-in or work(,? on that list| that| , that|, that)/);
});

test("a second run of the rebuild keeps its list, its decision and each recorded yes", async () => {
  expect(await part(record, "A run that stopped can go on.", "12. Kore installs no")).toContain(
    "Keep that list, its decision and each recorded yes.",
  );
});

test("the removal summary names the request and the yes of the step", async () => {
  expect(await removal()).toContain(
    "That step turns the sandbox API off, makes the list of the sandboxes, writes the request with the list, gets each yes, ends each one and looks again.",
  );
});

test("the chart warning names each of its procedures that changes a pool", async () => {
  expect(await warning()).toContain("The steps below, to free the disk, to rebuild and to remove the component, make such changes.");
});

test("the safety principles name the stricter exception beside the money limit", async () => {
  expect(await part("docs/principles/safety/README.md", "[Agents have full autonomy, except for money]", "[Data outlives its workload]")).toContain(
    "An agent asks the owner, who pays, before an action that adds cost. One recorded exception is stricter: the delete of an agent sandbox with a sign-in or work, or in doubt, also needs the owner's yes.",
  );
});
