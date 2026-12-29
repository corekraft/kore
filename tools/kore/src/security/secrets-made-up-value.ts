export const madeUpStart = "made-up-";

function startsMadeUp(text: string): boolean {
  return text.startsWith(madeUpStart);
}

export function madeUpNameRefusal(
  name: string,
  value: string,
): string | undefined {
  if (!startsMadeUp(name) || startsMadeUp(value)) {
    return undefined;
  }
  return `The secret name \`${name}\` starts with \`${madeUpStart}\`, so its value must start with \`${madeUpStart}\` too. Send a value that starts with \`${madeUpStart}\`, or rename the secret so that its name does not start with \`${madeUpStart}\`.`;
}

export function madeUpWritePasses(
  name: string,
  value: string,
  settingOn: boolean,
): boolean {
  return settingOn && startsMadeUp(name) && startsMadeUp(value);
}
