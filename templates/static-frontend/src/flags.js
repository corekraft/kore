export const FLAGS_PATH = "/api/flags";

function onFlagsOf(answer) {
  if (typeof answer !== "object" || answer === null || Array.isArray(answer)) {
    return new Set();
  }
  return new Set(Object.keys(answer).filter((name) => answer[name] === true));
}

export async function readFlags({
  fetch = globalThis.fetch,
  path = FLAGS_PATH,
} = {}) {
  let on = new Set();
  try {
    const response = await fetch(path, {
      headers: { accept: "application/json" },
      credentials: "same-origin",
    });
    if (response.ok) {
      on = onFlagsOf(await response.json());
    }
  } catch {
    on = new Set();
  }
  return { isOn: (flag) => on.has(flag) };
}
