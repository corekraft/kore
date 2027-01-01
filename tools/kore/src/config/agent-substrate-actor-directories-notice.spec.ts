import { expect, test } from "vitest";
import {
  freeSpace,
  listStep,
  notice,
  part,
  rebuild,
  record,
  recordTitle,
  removal,
  serviceEnds,
  warning,
  withWork,
} from "./agent-substrate-actor-directories-support.js";

test("the record says that its exception makes the money limit stricter, as the principle permits", async () => {
  expect(await part(record, "Refines:", "## Decision")).toContain(
    "This is the recorded exception that is stricter, as [Agents have full autonomy, except for money](../../../principles/safety/agents-have-autonomy-except-for-money.md) permits: an agent can make the limit stricter.",
  );
});

test("the principle page names the stricter exception and links the record that holds it", async () => {
  expect(
    await part(
      "docs/principles/safety/agents-have-autonomy-except-for-money.md",
      "Each gate applies",
      "**The limit is money.**",
    ),
  ).toContain(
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
  expect(
    await part(
      "docs/principles/README.md",
      "[Agents have full autonomy, except for money]",
      "[Record each significant change",
    ),
  ).toContain(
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
    expect(text).not.toMatch(
      /nobody pushed|not pushed|did not push|git status/,
    );
  }
});

test("the removal leaves no name in a directory for a person to delete", async () => {
  expect(await removal()).toContain(
    "Nobody removes a name in those directories by hand.",
  );
});

test("the chart NOTICE points to the list-and-delete step before any delete or worker pool change", async () => {
  expect(await warning()).toContain(
    `Before you delete an agent sandbox or its state, scale a worker pool to 0 or remove one, do the list-and-delete step of the record "${recordTitle}", in ${record}. It says what work is, what the holder confirms, when the owner's yes is necessary and when the service ends a sandbox by itself. Without that step, delete nothing and scale no worker pool to 0. Make no pull request of that step for a delete or a scale, because they change no image and open no writes. The rebuild in the record, and the steps below to free the space and to remove the component, say which parts of the step they use. In each of them, a sandbox with a sign-in or work, or in doubt, needs the owner's yes.`,
  );
});

test("the chart NOTICE copies no rule for work or for an end by the service", async () => {
  const chart = await part(notice, "While ", "A second run can follow");

  expect(
    [...withWork, ...serviceEnds].filter((sentence) =>
      chart.includes(sentence),
    ),
  ).toEqual([]);
  expect(chart).not.toMatch(
    /rules above|yes as above|Owner-main records each yes|request in a ticket/,
  );
});

test("before the disk is freed, the record's list, request and yes come before the pools go to 0", async () => {
  expect(await freeSpace()).toContain(
    `Before step 2, use the list-and-delete step of the record "${recordTitle}" to turn the sandbox API off, to make the list, to write the request and to get each yes. Before the step turns the sandbox API off, write in a ticket whether it was on. That ticket gets the request. A second run does not write it again. Use the sources, the stop rules and the rules for a delete of the list-and-delete step. Do not use the two count rules. If the directories have more names than there are records, a name without a record counts as in doubt. Then the owner's yes gives each name of the request, too. Do not use the delete, the wait or the pull request of that step, because step 4 here deletes the actor state. The request gives each record and each name that you found in the directories. Each yes stands before step 2. Read the sources again directly before step 2. If they show a sandbox or a name that the request does not give, stop. 1. Save the replica counts.`,
  );
});

test("after the disk is freed, the sandbox API goes on again only if the ticket says that it was on", async () => {
  expect(await freeSpace()).toContain(
    "--replicas=<count> Then turn the sandbox API on again, only if that ticket says that it was on.",
  );
});

test("the removal of the component names the step of the record", async () => {
  expect(await removal()).toContain(
    "The rules of the list-and-delete step of the record apply here.",
  );
});

test("a second run of the removal goes on only with the recorded list and each yes that it needs", async () => {
  expect(
    await part(
      notice,
      "A second run can follow",
      "First delete each WorkerPool",
    ),
  ).toContain(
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
  const steps = await part(
    record,
    "A change of the sandbox image has these steps",
    "3. Record the golden digest",
  );

  expect(steps).toContain(
    "a recorded decision on the exact list of the request.",
  );
  expect(steps).toContain(
    "First get a recorded decision on the sandboxes that the output names.",
  );
  expect(steps).not.toContain("this exact list");
});

test("each consenter sentence of the image change covers a sandbox in doubt", async () => {
  const steps = await part(
    record,
    "A change of the sandbox image has these steps",
    "3. Record the golden digest",
  );

  expect(
    steps.split("For each sandbox with a sign-in or work, or in doubt,"),
  ).toHaveLength(3);
  expect(steps).not.toMatch(
    /a sandbox with a sign-in or work(,? on that list| that| , that|, that)/,
  );
});

test("a second run of the rebuild keeps its list, its decision and each recorded yes", async () => {
  expect(
    await part(record, "A run that stopped can go on.", "12. Kore installs no"),
  ).toContain("Keep that list, its decision and each recorded yes.");
});

test("the removal summary names the request and the yes of the step", async () => {
  expect(await removal()).toContain(
    "That step turns the sandbox API off, makes the list of the sandboxes, writes the request with the list, gets each yes, ends each one and looks again.",
  );
});

test("the chart warning names each of its procedures that changes a pool", async () => {
  expect(await warning()).toContain(
    "The steps below, to free the disk, to rebuild and to remove the component, make such changes.",
  );
});

test("the safety principles name the stricter exception beside the money limit", async () => {
  expect(
    await part(
      "docs/principles/safety/README.md",
      "[Agents have full autonomy, except for money]",
      "[Data outlives its workload]",
    ),
  ).toContain(
    "An agent asks the owner, who pays, before an action that adds cost. One recorded exception is stricter: the delete of an agent sandbox with a sign-in or work, or in doubt, also needs the owner's yes.",
  );
});
