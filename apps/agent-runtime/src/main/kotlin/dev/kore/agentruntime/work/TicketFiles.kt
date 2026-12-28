package dev.kore.agentruntime.work

import dev.kore.agentruntime.result.DeletedFile
import dev.kore.agentruntime.result.ProtectedFiles
import dev.kore.agentruntime.result.SecretForms

class WorkFilesRefused(
    val entry: String,
) : RuntimeException(
        "The section Files of the ticket names `$entry`, which a fixed rule refuses. The permitted forms are: a file in a source folder of an app (apps/<app>/src/<path>, apps/<app>/bff/src/<path> or apps/<app>/frontend/src/<path>); a file in tools/kore/src or tools/kore/integration; a Markdown file below docs/ that is not under decisions, ideas or agents; " +
            "the relay files apps/agent-runtime/image/relay.py and apps/agent-runtime/image/test_relay.py. A folder entry ends with /, and it is at or below one of the source folders or docs/. No name in the path may be a refused name. " +
            "Correct `$entry` or remove it from the section Files, then send the ticket again.",
    )

internal object TicketFiles {
    private const val NAME_LIMIT = 200
    private val prodToken = Regex("""(^|[/._-])prod([/._-]|$)""")
    private val keyFile = Regex("""(\.(key|pem|age|p12|pfx|jks|keystore)|(^|/)id_(rsa|ed25519|ecdsa)[^/]*)$""")
    private val imageFiles = setOf("apps/agent-runtime/image/relay.py", "apps/agent-runtime/image/test_relay.py")
    private val refusedFolders =
        listOf(
            listOf("apps", "agent-runtime", "src"),
            listOf("apps", "grants"),
            listOf("apps", "credential-provider"),
            listOf("tools", "kore", "src", "security"),
            listOf("tools", "kore", "src", "ticket-result"),
            listOf("tools", "kore", "integration", "contracts"),
        )
    private val refusedWords =
        listOf(
            "guard", "policy", "policies", "admission", "authoriz", "authz", "rbac", "permission", "credential",
            "secret", "grants", "security", "signin", "sign-in", "login", "token", "keycloak", "session", "password",
        )
    private val refusedNames = setOf("auth", "access", "identity", "gate", "gates", "resources", "migrations", "migration")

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

    fun refusedEntry(entries: List<String>): String? = entries.firstOrNull { !startable(it) }

    fun allows(
        entries: List<String>,
        path: String,
    ): Boolean = entries.any { entry -> if (entry.endsWith("/")) path.startsWith(entry) else path == entry }

    fun permits(
        entries: List<String>,
        path: String,
    ): Boolean = allows(entries, path) && allowedForm(path) && !refused(path)

    fun nameable(path: String): Boolean =
        path.length <= NAME_LIMIT && path.all { it in ' '..'~' } && !SecretForms.foundIn(DeletedFile(path))

    private fun startable(entry: String): Boolean =
        if (entry.endsWith("/")) atOrBelowRoot(entry) && !refused(entry) else permits(listOf(entry), entry)

    private fun atOrBelowRoot(folder: String): Boolean {
        val parts = folder.trimEnd('/').split('/')
        val appSource = parts.size >= 3 && parts[0] == "apps" && parts[2] == "src"
        val appNestedSource = parts.size >= 4 && parts[0] == "apps" && parts[2] in setOf("bff", "frontend") && parts[3] == "src"
        val tool = parts.size >= 3 && parts[0] == "tools" && parts[1] == "kore" && parts[2] in setOf("src", "integration")
        return appSource || appNestedSource || tool || parts[0] == "docs"
    }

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
            prodToken.containsMatchIn(lower) ||
            lower.startsWith("docs/agents/") ||
            parts.first() == "docs" && ("decisions" in parts || "ideas" in parts) ||
            parts.any(::refusedSegment) ||
            refusedFolders.any { startsWithSegments(parts, it) }
    }

    private fun refusedSegment(segment: String): Boolean {
        val stem = segment.trimStart('.').substringBefore('.')
        return refusedWords.any { segment.contains(it) } ||
            authNotAuthor(segment) ||
            segment in refusedNames ||
            stem in refusedNames ||
            segment.startsWith("gate-") ||
            segment.contains("-gate")
    }

    private fun authNotAuthor(segment: String): Boolean =
        Regex("auth").findAll(segment).any { match ->
            !segment.startsWith("author", match.range.first) || segment.startsWith("authoriz", match.range.first)
        }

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
