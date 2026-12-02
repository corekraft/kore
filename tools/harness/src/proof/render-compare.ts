import { splitObjects, type RenderObject } from "./objects.js";

export interface ObjectRef {
  kind: string;
  namespace: string;
  name: string;
}

export type ObjectChange = "changed" | "missing" | "added" | "moved";

export type RenderComparison =
  | { identical: true }
  | { identical: false; change: ObjectChange; object: ObjectRef };

function keysOf(objects: readonly RenderObject[]): string[] {
  const seen = new Map<string, number>();
  return objects.map((object) => {
    const identity = JSON.stringify([
      object.kind,
      object.namespace,
      object.name,
    ]);
    const count = seen.get(identity) ?? 0;
    seen.set(identity, count + 1);
    return `${identity}#${count}`;
  });
}

function refOf({ kind, namespace, name }: RenderObject): ObjectRef {
  return { kind, namespace, name };
}

export function compareRenders(off: string, main: string): RenderComparison {
  if (off === main) {
    return { identical: true };
  }
  const offObjects = splitObjects(off);
  const mainObjects = splitObjects(main);
  const offKeys = keysOf(offObjects);
  const mainKeys = keysOf(mainObjects);
  const mainByKey = new Map(
    mainKeys.map((key, index) => [key, mainObjects[index]] as const),
  );
  const offByKey = new Set(offKeys);

  for (const [index, object] of offObjects.entries()) {
    const counterpart = mainByKey.get(offKeys[index] ?? "");
    if (counterpart === undefined) {
      return { identical: false, change: "added", object: refOf(object) };
    }
    if (counterpart.text !== object.text) {
      return { identical: false, change: "changed", object: refOf(object) };
    }
  }
  for (const [index, object] of mainObjects.entries()) {
    if (!offByKey.has(mainKeys[index] ?? "")) {
      return { identical: false, change: "missing", object: refOf(object) };
    }
  }
  const moved = offKeys.findIndex((key, index) => key !== mainKeys[index]);
  const object = offObjects[moved];
  if (object === undefined) {
    throw new Error(
      "compareRenders found the two renders different, yet no object in them differs. This is a bug in compareRenders or splitObjects, not in the renders. Report it with both renders: the flag-off render and main's.",
    );
  }
  return { identical: false, change: "moved", object: refOf(object) };
}
