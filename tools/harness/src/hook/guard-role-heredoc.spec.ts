import { beforeEach, describe, expect, it, vi } from "vitest";
import { withoutRegexTests } from "./guard-role-reach.js";
import { withoutDataHeredocs } from "./guard-role-heredoc.js";

vi.mock("./guard-role-reach.js");

beforeEach(() => {
  vi.mocked(withoutRegexTests).mockImplementation((text) =>
    text.replaceAll(/\/serviceListenerSets\//g, " "),
  );
});

describe("withoutDataHeredocs: a heredoc that goes to a file is not data", () => {
  it("keeps the body when the heredoc goes to a file", () => {
    for (const first of [
      "cat <<'EOF' > out.sh",
      "cat > out.sh <<'EOF'",
      "cat >> out.sh <<'EOF'",
      "cat <<'EOF' 1> out.sh",
      "cat <<'EOF' &> out.sh",
      "tee out.sh <<'EOF'",
      "tee -a out.sh <<'EOF'",
      "cat <<'EOF' | tee out.sh",
    ]) {
      const command = `${first}\ntouch /Users/jun/y\nEOF`;

      expect(withoutDataHeredocs(command)).toBe(command);
    }
  });

  it("passes each line of a body that goes to a file through the regex cut, and keeps the other words", () => {
    expect(
      withoutDataHeredocs(
        "cat >> a.ts <<'EOF'\nargs.some((arg) => /serviceListenerSets/.test(arg));\ntouch /Users/jun/y\nEOF",
      ),
    ).toBe(
      "cat >> a.ts <<'EOF'\nargs.some((arg) =>  .test(arg));\ntouch /Users/jun/y\nEOF",
    );
  });
});

describe("withoutDataHeredocs: an operator that the shell does not read as a heredoc starts no data", () => {
  it("keeps the lines after a heredoc operator in a comment", () => {
    const command = "cat a # <<'EOF'\ntouch /Users/jun/x\nEOF";

    expect(withoutDataHeredocs(command)).toBe(command);
  });

  it("keeps the lines after a heredoc operator inside quotes", () => {
    for (const first of [
      `cat "<<'EOF'"`,
      "cat '<<\"EOF\"'",
      "echo `cat <<'EOF'`",
    ]) {
      const command = `${first}\ntouch /Users/jun/x\nEOF`;

      expect(withoutDataHeredocs(command)).toBe(command);
    }
  });

  it("keeps the lines after a heredoc operator in a quote that an earlier line opened", () => {
    const command = "echo 'a\ncat <<'EOF'\ntouch /Users/jun/x\nEOF";

    expect(withoutDataHeredocs(command)).toBe(command);
  });

  it("keeps the lines when the heredoc line continues on the next line", () => {
    const command = "cat <<'EOF' \\\n| sh\ntouch /Users/jun/x\nEOF";

    expect(withoutDataHeredocs(command)).toBe(command);
  });

  it("keeps the lines when the heredoc line leaves a quote open", () => {
    const command = "cat <<'EOF' 'a\ntouch /Users/jun/x\nEOF";

    expect(withoutDataHeredocs(command)).toBe(command);
  });

  it("still removes the body when the line has a closed quote and a hash in a word", () => {
    expect(withoutDataHeredocs("cat 'a b' x#y <<'EOF'\nbody\nEOF")).toBe(
      "cat 'a b' x#y <<'EOF'",
    );
  });
});

describe("withoutDataHeredocs: a quoted heredoc that cat or tee only shows is data", () => {
  const BODY = "echo done";

  it("removes the body and the terminator and keeps the command line", () => {
    expect(withoutDataHeredocs(`cat <<'EOF'\n${BODY}\nEOF`)).toBe(
      "cat <<'EOF'",
    );
    expect(withoutDataHeredocs(`cat <<'EOF' 2>&1\n${BODY}\nEOF`)).toBe(
      "cat <<'EOF' 2>&1",
    );
    expect(withoutDataHeredocs(`cat <<'EOF' >&2\n${BODY}\nEOF`)).toBe(
      "cat <<'EOF' >&2",
    );
    expect(withoutDataHeredocs(`tee <<'EOF'\n${BODY}\nEOF`)).toBe(
      "tee <<'EOF'",
    );
  });

  it("keeps every command after the terminator", () => {
    expect(
      withoutDataHeredocs(
        `cat <<"EOF"\n${BODY}\nEOF\ncd /home/agent/development/corekraft/kore`,
      ),
    ).toBe('cat <<"EOF"\ncd /home/agent/development/corekraft/kore');
  });

  it("removes a body whose terminator is indented by <<-", () => {
    expect(withoutDataHeredocs("cat <<-'EOF'\n\tbody\n\tEOF\nls")).toBe(
      "cat <<-'EOF'\nls",
    );
  });
});

describe("withoutDataHeredocs: other heredocs are read", () => {
  it("keeps the body of an unquoted delimiter, which the shell expands", () => {
    const command = `cat <<EOF\n$(cd /etc)\nEOF`;

    expect(withoutDataHeredocs(command)).toBe(command);
  });

  it("keeps the body when an interpreter reads it", () => {
    for (const first of [
      "python3 - <<'EOF'",
      "node - <<'EOF'",
      "bash <<'EOF'",
    ]) {
      const command = `${first}\nrm /etc/x\nEOF`;

      expect(withoutDataHeredocs(command)).toBe(command);
    }
  });

  it("keeps the body when cat pipes it on", () => {
    const command = "cat <<'EOF' | bash\nrm /etc/x\nEOF";

    expect(withoutDataHeredocs(command)).toBe(command);
  });

  it("keeps the rest of the command when the terminator is missing", () => {
    const command = "cat <<'EOF'\nrm /etc/x";

    expect(withoutDataHeredocs(command)).toBe(command);
  });

  it("leaves a command with no heredoc as it is", () => {
    expect(withoutDataHeredocs("cat a <<< b\nls")).toBe("cat a <<< b\nls");
  });
});

describe("withoutDataHeredocs: a body is data only for a top-level cat or tee line that ends the command", () => {
  const BODY = "touch /Users/jun/m";

  it("keeps the body when a group, a subshell or a substitution is open", () => {
    for (const [first, last] of [
      ["(true; cat <<'EOF'", ") | sh"],
      ["eval $(true; cat <<'EOF'", ")"],
      ["{ true; cat <<'EOF'", "} | sh"],
      ["bash <(true; cat <<'EOF'", ")"],
      ["f() { cat <<'EOF'", "}; f | sh"],
    ]) {
      const command = `${first}\n${BODY}\nEOF\n${last}`;

      expect(withoutDataHeredocs(command)).toBe(command);
    }
  });

  it("keeps the body when the output goes to a descriptor or a process substitution", () => {
    for (const first of [
      "exec 3> >(sh); cat <<'EOF' >&3",
      "cat <<'EOF' > >(sh)",
      "cat <<'EOF' $(sh)",
    ]) {
      const command = `${first}\n${BODY}\nEOF`;

      expect(withoutDataHeredocs(command)).toBe(command);
    }
  });

  it("keeps the body when a pipe starts the line after the terminator", () => {
    const command = `cat <<'EOF'\n${BODY}\nEOF\n| sh`;

    expect(withoutDataHeredocs(command)).toBe(command);
  });

  it("removes the body after a group or a subshell that is closed", () => {
    expect(withoutDataHeredocs(`(cd x) && cat <<'EOF'\n${BODY}\nEOF`)).toBe(
      "(cd x) && cat <<'EOF'",
    );
    expect(withoutDataHeredocs(`{ a; }\ncat <<'EOF'\n${BODY}\nEOF`)).toBe(
      "{ a; }\ncat <<'EOF'",
    );
    expect(withoutDataHeredocs(`cat <<'EOF' >&2\n${BODY}\nEOF`)).toBe(
      "cat <<'EOF' >&2",
    );
  });
});
