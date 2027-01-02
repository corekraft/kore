export interface BaselineFinding {
  path: string;
  addedLines: string[];
}

export interface ChangedFile {
  headPath: string | undefined;
  mainPath: string | undefined;
}

export interface BaselineReader {
  changedFiles(): ChangedFile[];
  readMain(path: string): string | undefined;
  readHead(path: string): string | undefined;
}

const LIST_FILE_NAME = /(^|\/)(detekt-baseline(-[^/]+)?\.xml|knip-list\.json)$/;

export function isBaselineList(path: string): boolean {
  return LIST_FILE_NAME.test(path);
}

function linesOf(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "");
}

export function addedLines(mainText: string, headText: string): string[] {
  const unmatched = new Map<string, number>();
  for (const line of linesOf(mainText)) {
    unmatched.set(line, (unmatched.get(line) ?? 0) + 1);
  }
  const added: string[] = [];
  for (const line of linesOf(headText)) {
    const left = unmatched.get(line) ?? 0;
    if (left > 0) {
      unmatched.set(line, left - 1);
    } else {
      added.push(line);
    }
  }
  return added;
}

function deletesAList(files: ChangedFile[]): boolean {
  return files.some(
    (file) =>
      file.headPath === undefined &&
      file.mainPath !== undefined &&
      isBaselineList(file.mainPath),
  );
}

export function checkBaselineLists(reader: BaselineReader): BaselineFinding[] {
  const files = reader.changedFiles();
  const shrinking = deletesAList(files);
  const findings: BaselineFinding[] = [];
  const lists = files
    .filter((file) => file.headPath !== undefined)
    .filter((file) => isBaselineList(file.headPath ?? ""))
    .sort((a, b) => (a.headPath ?? "").localeCompare(b.headPath ?? ""));
  for (const { headPath, mainPath } of lists) {
    if (headPath === undefined) {
      continue;
    }
    const headText = reader.readHead(headPath);
    if (headText === undefined) {
      continue;
    }
    if (mainPath === undefined) {
      if (shrinking) {
        findings.push({ path: headPath, addedLines: addedLines("", headText) });
      }
      continue;
    }
    const mainText = reader.readMain(mainPath);
    if (mainText === undefined) {
      continue;
    }
    const added = addedLines(mainText, headText);
    if (added.length > 0) {
      findings.push({ path: headPath, addedLines: added });
    }
  }
  return findings;
}

export function describeBaselineFinding(finding: BaselineFinding): string {
  const count = finding.addedLines.length;
  const noun = count === 1 ? "line" : "lines";
  const listed = finding.addedLines.map((line) => `\`${line}\``).join(", ");
  return `\`${finding.path}\` adds ${count} ${noun} that main does not have: ${listed}. A list of old findings only shrinks. Remove each new line from the list, and fix its finding in the code.`;
}
