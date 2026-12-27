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

    private fun refused(entry: String): Boolean {
        val lower = entry.lowercase()
        val parts = lower.trimEnd('/').split('/')
        return unsafe(entry, parts) ||
            ProtectedFiles.holds(entry.trimEnd('/')) ||
            "keys" in parts ||
            keyFile.containsMatchIn(lower) ||
            parts.any { "rbac" in it } ||
            lower.startsWith("infra/policies/") ||
            prodToken.containsMatchIn(lower) ||
            lower.startsWith("docs/agents/") ||
            parts.first() == "docs" && ("decisions" in parts || "ideas" in parts)
    }

    private fun unsafe(
        entry: String,
        parts: List<String>,
    ): Boolean =
        entry.startsWith("/") ||
            entry.contains("..") ||
            entry.any { it !in ' '..'~' || it == '\\' } ||
            parts.any { it.isEmpty() || it == "." || it == ".git" }
}
