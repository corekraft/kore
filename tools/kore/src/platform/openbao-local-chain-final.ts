const finalMarks = [
  "The bootstrap policy has ended",
  "The old token still works after the disable",
  "The second login still works after the mount was disabled",
  "gets 403, and the ordinary login as the role",
  "A new start gets the same refusal",
  "This store holds a value that the chain did not write",
];

export function isFinalFailure(message: string): boolean {
  return finalMarks.some((mark) => message.includes(mark));
}

export function noNewStartLine(message: string): string {
  return `No new start is possible. ${message} The chain cannot finish from here: a new start of the chain does not help, so do not run it again. Ask the lead how to proceed.`;
}
