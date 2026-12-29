package dev.kore.agentruntime.result

import java.util.Base64
import java.util.HexFormat
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class ResultCheckTest {
    private val check = ResultCheck()

    private val mebibyte = 1024 * 1024

    private val claudeToken = "sk-" + "ant-" + "oat01-" + "a1B2".repeat(12)

    private fun written(
        path: String,
        content: String = "text",
        mode: String = "100644",
    ) = WrittenFile(path, mode, content.toByteArray())

    private fun accepted(vararg namedToReader: String) = ResultVerdict.Accepted(namedToReader.toList())

    private fun refused(refusal: ResultRefusal) = ResultVerdict.Refused(refusal)

    private fun assertEachRefused(
        refusal: ResultRefusal,
        changes: List<FileChange>,
    ) = changes.forEach { assertEquals(refused(refusal), check.check(listOf(it)), it.path) }

    private fun assertEachPathRefused(
        refusal: ResultRefusal,
        vararg paths: String,
    ) = assertEachRefused(refusal, paths.flatMap { listOf(written(it), DeletedFile(it)) })

    @Test
    fun `accepts written, executable and deleted files and names none of them to the reader`() {
        val changes =
            listOf(
                written("apps/agent-runtime/src/main/kotlin/New.kt"),
                written("scripts/run.sh", mode = "100755"),
                DeletedFile("docs/old.md"),
            )

        assertEquals(accepted(), check.check(changes))
    }

    @Test
    fun `refuses a path that leaves the tree or reaches into git`() {
        assertEachPathRefused(
            ResultRefusal.RESULT_PATH,
            "",
            "/etc/passwd",
            "../outside",
            "a/../b",
            "a/./b",
            "a//b",
            "a/",
            "a\nb",
            ".git/config",
            ".Git",
            "a/.GIT/hooks/pre-commit",
        )
    }

    @Test
    fun `refuses a path with a character outside ASCII`() {
        assertEachPathRefused(ResultRefusal.RESULT_PATH, "a/\u00e9.txt", "\uff0egithub/a.yml", "docs/\ufb01le.md")
    }

    @Test
    fun `gives a verdict for a text or a name that repeats one part many times`() {
        val begin = "-----BEGIN " + "PRIVATE KEY-----"
        val parts = ".a".repeat(100_000)

        listOf("\n", "\\n").forEach {
            assertEquals(accepted(), check.check(listOf(written("a", begin + it.repeat(100_000)))))
        }
        assertEachPathRefused(ResultRefusal.RESULT_PROTECTED_FILE, "mise$parts.toml")
        listOf("tsconfig$parts.json", "vite$parts.config.ts", "vitest$parts.config.ts").forEach {
            assertEquals(accepted(it), check.check(listOf(written(it))))
        }
    }

    @Test
    fun `refuses one path that the result gives two times`() {
        assertEquals(
            refused(ResultRefusal.RESULT_PATH),
            check.check(listOf(written("a.txt"), DeletedFile("a.txt"))),
        )
    }

    @Test
    fun `refuses two paths that differ only in letter case`() {
        assertEquals(refused(ResultRefusal.RESULT_PATH), check.check(listOf(written("a.txt"), written("A.txt"))))
    }

    @Test
    fun `refuses a rename that changes only the letter case, which is made outside the sandbox`() {
        assertEquals(refused(ResultRefusal.RESULT_PATH), check.check(listOf(DeletedFile("A.txt"), written("a.txt"))))
    }

    @Test
    fun `accepts the same file name in two different folders`() {
        assertEquals(accepted(), check.check(listOf(written("docs/a.txt"), written("scripts/a.txt"))))
    }

    @Test
    fun `refuses a file whose path is also a folder of another file of the result`() {
        assertEquals(refused(ResultRefusal.RESULT_PATH), check.check(listOf(written("x"), written("X/y"))))
    }

    @Test
    fun `accepts a file beside a folder whose name only starts like the file name`() {
        assertEquals(accepted(), check.check(listOf(written("x"), written("xy/z"))))
    }

    @Test
    fun `accepts a deleted file whose path becomes a folder`() {
        assertEquals(accepted(), check.check(listOf(DeletedFile("x"), written("x/y"))))
    }

    @Test
    fun `refuses a symbolic link, a submodule and each other mode`() {
        assertEachRefused(
            ResultRefusal.RESULT_MODE,
            listOf("120000", "160000", "040000", "100664").map { written("a", mode = it) },
        )
    }

    @Test
    fun `refuses a change below a protected folder, in each letter case`() {
        assertEachPathRefused(
            ResultRefusal.RESULT_PROTECTED_FILE,
            ".github/workflows/ci.yml",
            ".GitHub/actions/a.yml",
            ".claude/settings.json",
            "apps/kore/.claude/settings.json",
            "skills/bin/harness.mjs",
            "tools/harness/src/index.ts",
            "tools/kore/.husky/pre-commit",
            "infra/hosts/a.yaml",
            "Infra/Hosts/a.yaml",
            "infra/environments/local/environment.yaml",
            "Infra/Environments/nonprod/flags/a.json",
        )
    }

    @Test
    fun `refuses a file in the place of a protected folder or of a folder above one`() {
        assertEachPathRefused(
            ResultRefusal.RESULT_PROTECTED_FILE,
            ".github",
            "skills",
            "tools",
            "tools/kore",
            "tools/harness",
            "infra",
            "infra/hosts",
            "infra/environments",
        )
    }

    @Test
    fun `refuses a code ticket that changes the consent file, which is in the environment values`() {
        assertEachPathRefused(
            ResultRefusal.RESULT_PROTECTED_FILE,
            "infra/environments/nonprod/values/agent-runtime.yaml",
            "infra/environments/nonprod/flags/agent-runtime.json",
        )
    }

    @Test
    fun `refuses a protected file name in each folder`() {
        assertEachPathRefused(
            ResultRefusal.RESULT_PROTECTED_FILE,
            "AGENTS.md",
            "apps/kore/CLAUDE.md",
            "CLAUDE.local.md",
            "docs/agents.md",
            ".gitattributes",
            "a/.gitmodules",
        )
    }

    @Test
    fun `refuses each configuration file of mise`() {
        assertEachPathRefused(
            ResultRefusal.RESULT_PROTECTED_FILE,
            ".mise.toml",
            "mise.toml",
            "apps/kore/mise.local.toml",
            ".mise.ci.toml",
            ".miserc.toml",
            ".config/miserc.toml",
            "apps/kore/miserc.toml",
            ".config/mise/config.toml",
            ".config/mise/conf.d/a.toml",
            "mise/config.toml",
            "apps/kore/.tool-versions",
            "mise-tasks/build",
            ".mise-tasks/build",
        )
    }

    @Test
    fun `refuses a file that a tool on the host reads or runs because it is in the tree`() {
        assertEachPathRefused(
            ResultRefusal.RESULT_PROTECTED_FILE,
            "a/.MCP.json", "a/Claude.Local.MD", "GEMINI.md", "a/AGENTS.override.md", ".cursorrules",
            "apps/a/.envrc", ".env", "apps/a/.env.local", "apps/a/.npmrc", ".yarnrc", ".yarnrc.yml",
            ".pnpmfile.cjs", "bunfig.toml", "rust-toolchain.toml", "rust-toolchain",
            ".vscode/tasks.json", "apps/a/.Idea/x.xml", ".zed/tasks.json", ".cursor/mcp.json",
            ".codex/config.toml", ".gemini/settings.json", ".agents/skills/a.md",
            ".devcontainer/devcontainer.json", "apps/a/.husky/pre-commit", ".yarn/releases/y.cjs",
            ".cargo/config.toml", ".direnv/x", "apps/a/node_modules/x/index.js", ".venv/bin/python",
            "apps/a/.gradle/x", ".kore/state/a.json",
            ".sops.yaml", "a/.SOPS.yaml", ".trufflehog-exclude", "a/.trufflehog-exclude-tree",
            "binding.gyp", "a/Binding.GYP",
        )
    }

    @Test
    fun `refuses each configuration that a git hook loads`() {
        assertEachPathRefused(
            ResultRefusal.RESULT_PROTECTED_FILE,
            "a/lint-staged.config.js", "lint-staged.config.cjs", "lint-staged.config.mjs",
            "lint-staged.config.ts", "lint-staged.config.mts", "lint-staged.config.cts",
            "tools/kore/commitlint.config.js", "x/Commitlint.Config.CTS",
            ".lintstagedrc", "a/.lintstagedrc.json", ".commitlintrc", ".commitlintrc.yml",
        )
    }

    private val basePackage =
        """{"name":"a","scripts":{"test":"vitest","prepare":"husky"},"lint-staged":{"*.ts":"eslint"}}"""

    private fun packageVerdict(
        after: String,
        before: String? = basePackage,
    ) = check.check(listOf(written("a/package.json", after))) { path ->
        before?.takeIf { path == "a/package.json" }?.toByteArray()
    }

    @Test
    fun `refuses a package file that adds or changes what a git hook or an install runs`() {
        val changed =
            listOf(
                basePackage.replace("eslint", "sh"),
                basePackage.replace("husky", "sh"),
                basePackage.replace("\"name\":\"a\"", "\"commitlint\":{}"),
                basePackage.replace("\"test\":", "\"preinstall\":"),
                basePackage.replace("\"test\":", "\"install\":"),
                basePackage.replace("\"test\":", "\"postinstall\":"),
                basePackage.replace("\"test\":", "\"prepublish\":"),
                basePackage.replace("\"test\":", "\"preprepare\":"),
                basePackage.replace("\"test\":", "\"postprepare\":"),
                basePackage.replace("\"test\":", "\"dependencies\":"),
            )

        changed.forEach { assertEquals(refused(ResultRefusal.RESULT_PROTECTED_FILE), packageVerdict(it), it) }
        assertEquals(
            refused(ResultRefusal.RESULT_PROTECTED_FILE),
            packageVerdict("""{"scripts":{"postinstall":"sh"}}""", before = null),
        )
    }

    @Test
    fun `refuses a package file that is no JSON object`() {
        listOf("", "{", "[]", "{} {}", "{\"a\":1,}").forEach {
            assertEquals(refused(ResultRefusal.RESULT_PROTECTED_FILE), packageVerdict(it), it)
        }
    }

    @Test
    fun `names to the reader a package file that leaves those keys as they are`() {
        val named = accepted("a/package.json")
        val reordered = """{"lint-staged":{"*.ts":"eslint"},"scripts":{"prepare":"husky","test":"x"}}"""

        assertEquals(named, packageVerdict(reordered))
        assertEquals(named, packageVerdict("""{"dependencies":{"b":"1.0.0"}}"""))
        assertEquals(named, packageVerdict("""{"name":"new"}""", before = null))
    }

    @Test
    fun `accepts a file that only looks like a protected one`() {
        val paths =
            listOf(
                "docs/skills/a.md",
                "tools/harness-notes.md",
                "tools/kore/src/index.ts",
                "infra/hostsfile.md",
                "apps/a/github/b.yml",
                "docs/promise.toml",
                "infra/environments-notes.md",
                "docs/env.md",
                "a/environment.yaml",
                "a/.nvmrc",
            )

        assertEquals(accepted(), check.check(paths.map { written(it) }))
    }

    @Test
    fun `refuses more than 200 files`() {
        val changes = List(201) { written("f$it") }

        assertEquals(accepted(), check.check(changes.take(200)))
        assertEquals(refused(ResultRefusal.RESULT_TOO_LARGE), check.check(changes))
    }

    @Test
    fun `refuses one file over 1 MiB and a total over 5 MiB`() {
        val full = "x".repeat(mebibyte)
        val five = List(5) { written("f$it", full) }

        assertEquals(accepted(), check.check(five))
        assertEquals(
            refused(ResultRefusal.RESULT_TOO_LARGE),
            check.check(listOf(written("a", full + "x"))),
        )
        assertEquals(
            refused(ResultRefusal.RESULT_TOO_LARGE),
            check.check(five + written("one-more", "x")),
        )
    }

    @Test
    fun `refuses a Claude credential in a content or in a path`() {
        val file = "{\"claudeAi" + "Oauth\": {\"expiresAt\": 1}}"
        val field = "{\"refresh" + "Token\": \"" + "r".repeat(40) + "\"}"

        assertEachRefused(
            ResultRefusal.RESULT_SECRET,
            listOf(
                written("a", "key = $claudeToken"),
                written("b", file),
                written("c", field),
                written("notes/$claudeToken.txt"),
                DeletedFile("notes/$claudeToken"),
            ),
        )
    }

    @Test
    fun `refuses a GitHub token, an AWS key id and a private key`() {
        val classic = "gh" + "s_" + "a".repeat(36)
        val fine = "github" + "_pat_" + "a".repeat(60)
        val aws = "AK" + "IA" + "A".repeat(16)
        val key = "-----BEGIN RSA " + "PRIVATE KEY-----\n" + "M".repeat(64)
        val escaped = "-----BEGIN " + "PRIVATE KEY-----\\n" + "M".repeat(64)

        assertEachRefused(
            ResultRefusal.RESULT_SECRET,
            listOf(classic, fine, aws, key, escaped).map { written("a", it) },
        )
    }

    @Test
    fun `refuses a credential that is encoded one time`() {
        val field = "{\"refresh" + "Token\": \"" + "?".repeat(40) + "\"}"
        val base64 = Base64.getEncoder().encodeToString(claudeToken.toByteArray())
        val standard = Base64.getEncoder().encodeToString(field.toByteArray())
        val urlSafe = Base64.getUrlEncoder().withoutPadding().encodeToString(field.toByteArray())
        val hex = HexFormat.of().formatHex(claudeToken.toByteArray())
        val percent = claudeToken.replace("-", "%2D")

        assertEachRefused(
            ResultRefusal.RESULT_SECRET,
            listOf(base64, standard, urlSafe, hex, "a$hex", percent).map { written("a", it) } +
                written("notes/$base64"),
        )
    }

    @Test
    fun `refuses a credential that is split over lines, plain or encoded`() {
        val split = claudeToken.chunked(5).joinToString("\n    ")
        val trailing = claudeToken.chunked(5).joinToString("  \t\n\n  ")
        val escaped = claudeToken.chunked(5).joinToString(" \\\n")
        val wrapped = Base64.getEncoder().encodeToString(claudeToken.toByteArray()).chunked(20).joinToString("\r\n")
        val field = "{\"access" + "Token\": \"" + "r".repeat(20) + "\"}"

        assertEachRefused(
            ResultRefusal.RESULT_SECRET,
            listOf(split, trailing, escaped, wrapped, field).map { written("a", it) },
        )
    }

    @Test
    fun `names to the reader a file with a long string that looks random, not one with words or a file name`() {
        val random = "Zq7Lm2Xv9Rt4".repeat(3)
        val words = "The result check reads each file before the service shows anything to the operator."
        val fileName = "docs/domains/agent-runtime/decisions/0353-the-claude-sign-in-that-the-owner-makes.md"
        val changes = listOf(written("a", "key = $random"), written("b", words), written("c", fileName))

        assertEquals(accepted("a"), check.check(changes))
    }

    @Test
    fun `names to the reader a file with a long hex string, not one with digits or letters only`() {
        val hex = "3f9a".repeat(8)
        val changes = listOf(written("a", "key = $hex"), written("b", "1234".repeat(8)), written("c", "cafe".repeat(8)))

        assertEquals(accepted("a"), check.check(changes))
    }

    @Test
    fun `gives a verdict for one encoded run of five MiB`() {
        val large = ResultCheck(ResultLimits(fileBytes = 5 * mebibyte))

        assertEquals(accepted("a"), large.check(listOf(written("a", "q7Xz".repeat(5 * mebibyte / 4)))))
    }

    @Test
    fun `gives a verdict for five MiB of spaces`() {
        val large = ResultCheck(ResultLimits(fileBytes = 5 * mebibyte))

        assertEquals(accepted(), large.check(listOf(written("a", " ".repeat(5 * mebibyte)))))
    }

    @Test
    fun `accepts encoded text that holds no credential`() {
        val text =
            listOf(
                Base64.getEncoder().encodeToString("an ordinary sentence".toByteArray()),
                "0123456789abcdef".repeat(4),
                "https://example.test/a%20b%2Fc",
                "x".repeat(17),
            ).joinToString("\n")

        assertEquals(accepted("docs/a.md"), check.check(listOf(written("docs/a.md", text))))
    }

    @Test
    fun `accepts text that names a credential and holds none`() {
        val text =
            "A token starts with sk-ant- or ghp_. A key starts with -----BEGIN " + "PRIVATE KEY-----. " +
                "{\"accessToken\": \"\"}"

        assertEquals(accepted(), check.check(listOf(written("docs/a.md", text))))
    }

    @Test
    fun `reports the secret when the result breaks another rule too`() {
        val changes = listOf(written(".github/a.yml"), written("z", claudeToken))

        assertEquals(refused(ResultRefusal.RESULT_SECRET), check.check(changes))
    }

    @Test
    fun `names a changed package file, lock file, Gradle file or Dockerfile to the reader`() {
        val named =
            arrayOf(
                "Dockerfile",
                "apps/a/Dockerfile.sandbox",
                "apps/a/build.gradle.kts",
                "apps/a/gradle.lockfile",
                "apps/a/gradle.properties",
                "apps/a/gradle/libs.versions.toml",
                "apps/a/gradle/wrapper/gradle-wrapper.jar",
                "apps/a/gradle/wrapper/gradle-wrapper.properties",
                "apps/a/gradlew",
                "apps/a/gradlew.bat",
                "apps/a/sandbox.dockerfile",
                "apps/a/settings.gradle",
                "go.sum",
                "mise.lock",
                "npm-shrinkwrap.json",
                "package-lock.json",
                "package.json",
                "pnpm-lock.yaml",
                "uv.lock",
            )

        assertEquals(accepted(*named), check.check(named.map { written(it, "{}") } + written("a.kt")))
        assertEquals(accepted("package.json"), check.check(listOf(DeletedFile("package.json"))))
    }

    @Test
    fun `names a changed configuration of a check to the reader`() {
        val named =
            arrayOf(
                ".gitignore",
                ".prettierignore",
                "a/.eslintrc.json",
                "a/.gitignore",
                "a/.oxlintrc.json",
                "a/.prettierrc.json",
                "a/eslint.config.js",
                "a/oxlint.config.ts",
                "a/prettier.config.mjs",
                "a/tsconfig.build.json",
                "a/tsconfig.json",
                "a/vite.config.ts",
                "a/vitest.config.ts",
                "a/vitest.integration.config.ts",
                "a/vitest.workspace.ts",
                "ast-grep/rules/a.yml",
                "infra/policies/semgrep/a.yaml",
                "sgconfig.yml",
            )

        assertEquals(accepted(*named), check.check(named.map { written(it) } + written("a/vitest.spec.ts")))
    }
}
