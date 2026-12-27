package dev.kore.agentruntime.work

import dev.kore.agentruntime.result.ProtectedFiles

class WorkFilesRefused(
    val entry: String,
) : RuntimeException(
        "The section Files of the ticket names `$entry`, which a fixed rule refuses. " +
            "Remove `$entry` from the section Files, then send the ticket again.",
    )

internal object TicketFiles {
    private val prodToken = Regex("""(^|[/._-])prod([/._-]|$)""")
    private val keyFile = Regex("""(\.(key|pem|age|p12|pfx|jks|keystore)|(^|/)id_(rsa|ed25519|ecdsa)[^/]*)$""")
    private val imageFiles = setOf("apps/agent-runtime/image/relay.py", "apps/agent-runtime/image/test_relay.py")
    private val refusedFolders =
        listOf(
            listOf("apps", "grants"),
            listOf("apps", "credential-provider"),
            listOf("tools", "kore", "src", "security"),
            listOf("tools", "kore", "src", "ticket-result"),
            listOf("tools", "kore", "integration", "contracts"),
        )
    private val refusedNames = setOf("resources", "migrations", "migration")
    private val agentRuntimeRoot = listOf("apps", "agent-runtime", "src")
    private val agentRuntimePackages = setOf("result", "work", "policy")

    fun listedBy(body: String): List<String> {
        val lines = body.lines()
        val start = lines.indexOfFirst { it.trim() == "## Files" }
        if (start < 0) return emptyList()
        return lines
            .drop(start + 1)
            .takeWhile { !it.startsWith("#") }
            .map { it.trim() }
            .filter { it.startsWith("- ") }
            .map { it.removePrefix("- ").trim().removeSurrounding("`") }
            .filter { it.isNotEmpty() }
    }

    fun checkedBy(body: String): List<String> {
        val entries = listedBy(body)
        refusedEntry(entries)?.let { throw WorkFilesRefused(it) }
        return entries
    }

    fun refusedEntry(entries: List<String>): String? = entries.firstOrNull(::refused)

    fun allows(
        entries: List<String>,
        path: String,
    ): Boolean = entries.any { entry -> if (entry.endsWith("/")) path.startsWith(entry) else path == entry }

    fun permits(
        entries: List<String>,
        path: String,
    ): Boolean = allows(entries, path) && allowedForm(path) && !refused(path)

    private fun allowedForm(path: String): Boolean {
        val parts = path.split('/')
        val appSource = parts.size >= 4 && parts[0] == "apps" && parts[2] == "src"
        val appNestedSource = parts.size >= 5 && parts[0] == "apps" && parts[2] in setOf("bff", "frontend") && parts[3] == "src"
        val app = appSource || appNestedSource
        val tool = parts.size >= 4 && parts[0] == "tools" && parts[1] == "kore" && (parts[2] == "src" || parts[2] == "integration")
        val docs = parts[0] == "docs" && path.endsWith(".md") && parts.none { it in setOf("decisions", "ideas", "agents") }
        return app || tool || docs || path in imageFiles
    }

    private fun refused(path: String): Boolean {
        val lower = path.lowercase()
        val parts = lower.trimEnd('/').split('/')
        return unsafe(path, parts) ||
            ProtectedFiles.holds(path.trimEnd('/')) ||
            "keys" in parts ||
            keyFile.containsMatchIn(lower) ||
            parts.any { "rbac" in it } ||
            lower.startsWith("infra/policies/") ||
            prodToken.containsMatchIn(lower) ||
            lower.startsWith("docs/agents/") ||
            parts.first() == "docs" && ("decisions" in parts || "ideas" in parts) ||
            parts.any { it in refusedNames } ||
            refusedFolders.any { startsWithSegments(parts, it) } ||
            agentRuntimePackage(parts)
    }

    private fun agentRuntimePackage(parts: List<String>): Boolean =
        parts.size > 8 &&
            startsWithSegments(parts, agentRuntimeRoot) &&
            parts[3] in setOf("main", "test") &&
            parts.subList(4, 8) == listOf("kotlin", "dev", "kore", "agentruntime") &&
            parts[8] in agentRuntimePackages

    private fun startsWithSegments(
        parts: List<String>,
        prefix: List<String>,
    ): Boolean = parts.size >= prefix.size && parts.subList(0, prefix.size) == prefix

    private fun unsafe(
        entry: String,
        parts: List<String>,
    ): Boolean =
        entry.startsWith("/") ||
            entry.contains("..") ||
            entry.any { it !in ' '..'~' || it == '\\' } ||
            parts.any { it.isEmpty() || it == "." || it == ".git" }
}
