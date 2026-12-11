const OPTION_LETTER = /^\*{0,2}\(?([A-Za-z])(?:\)|:|\.(?=\s|\*|$))/;

export function optionLetterOf(option: string): string | undefined {
  return OPTION_LETTER.exec(option)?.[1];
}

export function optionNameOf(
  option: string,
  labelOf: (option: string) => string,
): string {
  return optionLetterOf(option) ?? labelOf(option);
}

export function optionNamed(
  options: readonly string[],
  name: string,
  labelOf: (option: string) => string,
): string | undefined {
  const wanted = name.toLowerCase();
  return options.find(
    (option) =>
      optionLetterOf(option)?.toLowerCase() === wanted ||
      labelOf(option).toLowerCase() === wanted,
  );
}
