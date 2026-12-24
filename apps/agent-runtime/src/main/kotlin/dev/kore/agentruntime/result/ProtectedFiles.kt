package dev.kore.agentruntime.result

internal object ProtectedFiles {
    private val foldersFromTheRoot =
        listOf(".github", "skills", "tools/harness", "tools/kore/.husky", "infra/hosts", "infra/environments")
    private val foldersAtEachDepth =
        setOf(
            ".claude", ".codex", ".agents", ".gemini", ".cursor",
            ".vscode", ".idea", ".zed", ".devcontainer",
            ".husky", ".direnv", ".yarn", ".cargo", ".gradle", ".venv", "node_modules", ".kore",
            "mise", ".mise", "mise-tasks", ".mise-tasks",
        )
    private val fileNames =
        setOf(
            "agents.md", "agents.override.md", "claude.md", "claude.local.md", "gemini.md",
            ".cursorrules", ".mcp.json",
            ".envrc", ".env", ".npmrc", ".yarnrc", ".yarnrc.yml", ".pnpmfile.cjs", "bunfig.toml",
            "rust-toolchain", "rust-toolchain.toml", ".tool-versions", ".sops.yaml",
            "binding.gyp",
            ".gitattributes", ".gitmodules",
        )
    private val namePrefixes = listOf(".env.", ".trufflehog-exclude", ".lintstagedrc", ".commitlintrc")
    private val hookConfiguration = Regex("""(lint-staged|commitlint)\.config\.[cm]?[jt]s""")
    private val miseConfiguration = Regex("""\.?mise(rc)?(\.[a-z0-9_.-]*)?\.toml""")

    fun holds(path: String): Boolean {
        val lower = path.lowercase()
        val parts = lower.split('/')
        return parts.any { it in foldersAtEachDepth } ||
            foldersFromTheRoot.any { lower == it || lower.startsWith("$it/") || it.startsWith("$lower/") } ||
            parts.last() in fileNames ||
            namePrefixes.any(parts.last()::startsWith) ||
            hookConfiguration.matches(parts.last()) ||
            miseConfiguration.matches(parts.last())
    }
}

internal object ReaderFiles {
    private val fileNames =
        setOf(
            "dockerfile",
            "go.sum",
            "gradle-wrapper.jar",
            "gradle-wrapper.properties",
            "gradle.lockfile",
            "gradle.properties",
            "gradlew",
            "gradlew.bat",
            "libs.versions.toml",
            "npm-shrinkwrap.json",
            "package-lock.json",
            "package.json",
            "pnpm-lock.yaml",
            ".gitignore",
            "sgconfig.yml",
            ".prettierignore",
        )
    private val endings = listOf(".lock", ".gradle", ".gradle.kts", ".dockerfile")
    private val checkFolders = setOf("ast-grep", "semgrep")
    private val checkConfigurations =
        listOf(
            Regex("""(eslint|oxlint|prettier|vite)(\.[a-z0-9_.-]*)?\.config\.[cm]?[jt]s"""),
            Regex("""vitest(\.[a-z0-9_.-]*)?\.(config|workspace)\.[cm]?[jt]s"""),
            Regex("""\.(eslintrc|oxlintrc|prettierrc)(\.[a-z]+)?"""),
            Regex("""tsconfig(\.[a-z0-9_.-]*)?\.json"""),
        )

    fun holds(path: String): Boolean {
        val name = path.substringAfterLast('/').lowercase()
        return name in fileNames ||
            endings.any(name::endsWith) ||
            name.startsWith("dockerfile.") ||
            checkConfigurations.any { it.matches(name) } ||
            path.lowercase().split('/').dropLast(1).any { it in checkFolders }
    }
}
