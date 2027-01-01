declare const domain: string;
declare const glob: string;
declare const node: { pattern: string };
declare const command: string;
declare const source: string;
declare const userInput: string;

// ok: kore-dynamic-regexp-exempt-files
new RegExp(
  `(?<![a-z0-9-])${domain.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![a-z0-9-])`,
  "i",
);
// ok: kore-dynamic-regexp-exempt-files
new RegExp(
  `^${glob
    .split("**")
    .map((part) =>
      part
        .split("*")
        .map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
        .join("[^/]*"),
    )
    .join(".*")}$`,
);
// ruleid: kore-dynamic-regexp-exempt-files
new RegExp(node.pattern);
// ok: kore-dynamic-regexp-exempt-files
new RegExp(`\\bkore(?: --)? ${command}\\b`);
// ok: kore-dynamic-regexp-exempt-files
new RegExp(source);

// ruleid: kore-dynamic-regexp-exempt-files
new RegExp(userInput);
// ruleid: kore-dynamic-regexp-exempt-files
RegExp(userInput, "g");
// ruleid: kore-dynamic-regexp-exempt-files
new RegExp(`^${userInput}$`);
// ruleid: kore-dynamic-regexp-exempt-files
new RegExp(`\\bkore(?: --)? ${userInput}\\b`);
// ruleid: kore-dynamic-regexp-exempt-files
new RegExp(source, "g");
