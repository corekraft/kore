package dev.kore.agentruntime.result

internal object ProtectedFiles {
    private val foldersFromTheRoot =
        listOf(".github", "skills", "tools/harness", "tools/kore/.husky", "infra/hosts")
    private val foldersAtEachDepth = setOf(".claude", "mise", ".mise", "mise-tasks", ".mise-tasks")
    private val fileNames =
        setOf("agents.md", "claude.md", "claude.local.md", ".gitattributes", ".gitmodules", ".tool-versions")
    private val miseConfiguration = Regex("""\.?mise(\.[a-z0-9_-]+)*\.toml""")

    fun holds(path: String): Boolean {
        val lower = path.lowercase()
        val parts = lower.split('/')
        return parts.any { it in foldersAtEachDepth } ||
            foldersFromTheRoot.any { lower == it || lower.startsWith("$it/") || it.startsWith("$lower/") } ||
            parts.last() in fileNames ||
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
        )
    private val endings = listOf(".lock", ".gradle", ".gradle.kts", ".dockerfile")

    fun holds(path: String): Boolean {
        val name = path.substringAfterLast('/').lowercase()
        return name in fileNames || endings.any(name::endsWith) || name.startsWith("dockerfile.")
    }
}
