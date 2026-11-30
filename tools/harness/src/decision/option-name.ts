/**
 * How a brief's option is named (#2846). An option opens with its letter, as "(b) Role definition only." or
 * "B: the local disk" does: optionally bold, then "(b)", "b)" or "b:". A reply or a reading names it by that
 * letter, or by its whole label, any case. Pure: the label is read through the `labelOf` the caller passes in.
 */

/** The letter an option opens with, or undefined when it opens with none. */
const OPTION_LETTER = /^\*{0,2}\(?([A-Za-z])(?:\)|:)/;

export function optionLetterOf(option: string): string | undefined {
  return OPTION_LETTER.exec(option)?.[1];
}

/** An option's name in a message or a refusal: its letter when it opens with one, else its label. */
export function optionNameOf(
  option: string,
  labelOf: (option: string) => string,
): string {
  return optionLetterOf(option) ?? labelOf(option);
}

/**
 * The option a reply or a reading names: the one whose letter, or whose label, is the name, in any case.
 * Undefined when the brief has none, so the caller refuses the name.
 */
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
