const IMAGE = "apps/agent-runtime/image/";

const CODE_WAYS: ReadonlyMap<number, readonly string[]> = new Map([
  [9304, [`${IMAGE}relay.py`, `${IMAGE}test_relay.py`]],
]);

export function codeWayFiles(ticket: number): readonly string[] | undefined {
  return CODE_WAYS.get(ticket);
}
