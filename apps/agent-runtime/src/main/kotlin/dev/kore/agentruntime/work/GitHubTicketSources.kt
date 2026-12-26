package dev.kore.agentruntime.work

import dev.kore.agentruntime.result.GITHUB_ANSWER_BYTES
import dev.kore.agentruntime.result.GitHubTransport
import dev.kore.agentruntime.result.GitHubUnreachable
import tools.jackson.core.JacksonException
import tools.jackson.databind.JsonNode
import tools.jackson.databind.ObjectMapper
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.OutputStream
import java.util.zip.ZipEntry
import java.util.zip.ZipInputStream
import java.util.zip.ZipOutputStream

private const val REPO = "corekraft/kore"
private val APP_LOGINS = listOf("kore-writer[bot]", "kore-reviewer[bot]", "kore-judge[bot]", "kore-orchestrator[bot]")
private val COMMIT_ID = Regex("[0-9a-f]{40}")
private const val MIB = 1024L * 1024
private const val DOCS_FILES = 1200
private const val DOC_BYTES = 2 * MIB
private const val DOCS_BYTES = 12 * MIB
private const val ARCHIVE_BYTES = 512 * MIB
private const val ARCHIVE_ENTRIES = 50_000
private const val BUFFER = 8192

class GitHubTicketSources(
    private val api: GitHubTransport,
    private val source: GitHubTransport,
    private val owner: String,
) : TicketSources {
    private val mapper = ObjectMapper()

    override fun read(ticket: Int): TicketSource {
        val issue = json("/repos/$REPO/issues/$ticket")
        if (owner.isBlank() && personOf(issue.get("user"))) throw OwnerLoginNotSet()
        if (issue.path("state").asText() != "open" || issue.hasNonNull("pull_request") || !trusted(issue.get("user"))) {
            throw TicketNotUsable()
        }
        val base = json("/repos/$REPO/commits/main").path("sha").asText()
        if (!COMMIT_ID.matches(base)) throw SourceUnreadable()
        val zip = answer(source, "/$REPO/zip/$base")
        return TicketSource(
            title = text(issue, "title"),
            body = issue.get("body")?.takeIf { it.isTextual }?.asText() ?: "",
            base = base,
            archive = archive(zip),
        )
    }

    private fun personOf(author: JsonNode?): Boolean = author?.path("type")?.asText() == "User"

    private fun trusted(author: JsonNode?): Boolean {
        val login = author?.path("login")?.asText().orEmpty()
        return login.isNotEmpty() &&
            when (author?.path("type")?.asText()) {
                "User" -> login == owner
                "Bot" -> login in APP_LOGINS
                else -> false
            }
    }

    private fun text(
        node: JsonNode,
        field: String,
    ): String = node.get(field)?.takeIf { it.isTextual }?.asText() ?: throw SourceUnreadable()

    private fun json(path: String): JsonNode {
        val node =
            try {
                mapper.readTree(answer(api, path))
            } catch (_: JacksonException) {
                throw SourceUnreadable()
            }
        if (!node.isObject) throw SourceUnreadable()
        return node
    }

    private fun answer(
        transport: GitHubTransport,
        path: String,
    ): ByteArray {
        val response =
            try {
                transport.send("GET", path, null)
            } catch (unreachable: GitHubUnreachable) {
                throw SourceUnreadable(unreachable.message)
            }
        response.failure?.let { throw SourceUnreadable(it.message) }
        if (response.status != 200 || response.body.size > GITHUB_ANSWER_BYTES) throw SourceUnreadable()
        return response.body
    }

    private fun archive(zip: ByteArray): ByteArray {
        val out = ByteArrayOutputStream()
        try {
            ZipOutputStream(out).use { writer ->
                ZipInputStream(zip.inputStream()).use { reader ->
                    var entries = 0
                    var unpacked = 0L
                    var docsFiles = 0
                    var docsBytes = 0L
                    while (true) {
                        val entry = reader.nextEntry ?: break
                        val name = entry.name
                        refuse(name)
                        entries++
                        if (entries > ARCHIVE_ENTRIES) throw SourceUnreadable()
                        val docs = !entry.isDirectory && name.substringAfter('/', "").startsWith("docs/")
                        val keep = ByteArrayOutputStream()
                        val size =
                            if (docs) {
                                reader.copy(keep, DOC_BYTES)
                            } else {
                                reader.copy(OutputStream.nullOutputStream(), ARCHIVE_BYTES - unpacked)
                            }
                        if (docs && size > DOC_BYTES) throw SourceTooLarge()
                        unpacked += size
                        if (unpacked > ARCHIVE_BYTES) throw SourceUnreadable()
                        if (!docs) continue
                        docsFiles++
                        docsBytes += size
                        if (docsFiles > DOCS_FILES || docsBytes > DOCS_BYTES) throw SourceTooLarge()
                        writer.putNextEntry(ZipEntry(name))
                        writer.write(keep.toByteArray())
                        writer.closeEntry()
                    }
                }
            }
        } catch (_: IOException) {
            throw SourceUnreadable()
        }
        return out.toByteArray()
    }

    private fun refuse(name: String) {
        if (name.startsWith("/") || name.contains("..") || name.any { it.isISOControl() }) throw SourceUnreadable()
    }

    private fun ZipInputStream.copy(
        sink: OutputStream,
        cap: Long,
    ): Long {
        val buffer = ByteArray(BUFFER)
        var total = 0L
        while (true) {
            val read = read(buffer)
            if (read < 0) return total
            total += read
            if (total > cap) return total
            sink.write(buffer, 0, read)
        }
    }
}
