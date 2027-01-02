import { describe, expect, it } from "vitest";
import { appDeclaredReadingOf } from "./app-declared-flags.js";
import { file } from "./tooling.fixtures.js";

const GATE =
  '@ConditionalOnProperty(name = ["grants.a"], havingValue = "true")';
const WORKER = "apps/grants/src/main/kotlin/dev/kore/grants/Worker.kt";
const OPEN = "apps/grants/src/main/kotlin/dev/kore/grants/test/Open.kt";
const OK = [GATE, "class Worker {", "}"];

const cannotRead = (path: string, line: number): string =>
  `${path}:${line}: the app flag rule cannot read this line as a declaration; write the annotation on its own line above the class, or move this code to its own pull request`;

const bodyFramework = (path: string, line: number, subject: string) =>
  `${path}:${line}: @Component sits in the body of ${subject}, and the framework loads it on its own. Move it into its own gated class, then rerun the precheck`;

const unplacedFramework = (subject: string, path: string) =>
  `${subject} in ${path} loads with grants.a off: the framework loads it, and no line gates it on that flag. Gate it behind the flag, then rerun the precheck`;

const readingOf = (texts: Record<string, string[]>) =>
  appDeclaredReadingOf(
    Object.keys(texts).map((path) => file(path, [])),
    [],
    {
      declared: new Map([["grants", new Map([["grants.a", false]])]]),
      texts: new Map(
        Object.entries(texts).map(([path, lines]) => [path, lines.join("\n")]),
      ),
    },
  );

describe("the app flag rule refuses a line of a closed class that it cannot read as a declaration", () => {
  it.each([
    ["an annotation and a class on one line", "@Component class Evil {"],
    [
      "two annotations and a modifier on one line",
      "@Service @Order(1) internal class Evil {",
    ],
    [
      "a configuration annotation with arguments on one line",
      "@Configuration(proxyBeanMethods = false) class Evil { @Bean fun worker() = Worker() }",
    ],
    ["a value class", "value class Evil(val s: String)"],
    ["a generic function", "fun <T> evil(t: T) { start() }"],
    ["an operator function", "operator fun Foo.plus(x: Int) = start()"],
  ])("refuses %s beside the gated class", (_, line) => {
    const reading = readingOf({ [WORKER]: [...OK, line] });
    expect(reading?.refusals).toContain(cannotRead(WORKER, 4));
  });

  it("refuses a class indented by one space after a closing brace", () => {
    const java = WORKER.replace(".kt", ".java");
    const reading = readingOf({
      [java]: [
        GATE,
        "class Worker {",
        "}",
        " @Component",
        " class Evil {",
        " }",
      ],
    });
    expect(reading?.refusals).toContain(cannotRead(java, 5));
  });

  it("refuses a plain class that no gate covers", () => {
    const reading = readingOf({
      [WORKER]: [...OK, "@Component", "class Evil {", "}"],
    });
    expect(reading?.refusals).toContain(unplacedFramework("Evil", WORKER));
  });

  it("accepts a gated class with nothing ungated beside it", () => {
    expect(readingOf({ [WORKER]: OK })?.refusals).toEqual([]);
  });
});

describe("the app flag rule reads a slash-star inside a string as text", () => {
  it("refuses a class that a glob in a string used to hide from the reader", () => {
    const reading = readingOf({
      [WORKER]: [
        GATE,
        "class Worker {",
        '  val p = "/api/**"',
        "}",
        "@Component",
        "class Evil {",
        "}",
        "/** doc */",
      ],
    });
    expect(reading?.refusals).toContain(unplacedFramework("Evil", WORKER));
  });
});

describe("the app flag rule refuses a framework annotation in the body of a gated class", () => {
  it("refuses @Component on a nested class", () => {
    const reading = readingOf({
      [WORKER]: [
        GATE,
        "class Worker {",
        "  @Component",
        "  class Inner {",
        "  }",
        "}",
      ],
    });
    expect(reading?.refusals).toContain(bodyFramework(WORKER, 3, "Worker"));
  });

  it("refuses @Component on a nested class written on one line", () => {
    const reading = readingOf({
      [WORKER]: [GATE, "class Worker {", "  @Component class Inner", "}"],
    });
    expect(reading?.refusals).toContain(bodyFramework(WORKER, 3, "Worker"));
  });
});

describe("the app flag rule counts a file under src/main as app source, not as a test", () => {
  it("refuses a framework class in a folder named test under src/main", () => {
    const reading = readingOf({
      [WORKER]: OK,
      [OPEN]: ["@Component", "class Open {", "}"],
    });
    expect(reading?.refusals).toContain(unplacedFramework("Open", OPEN));
  });
});
