package dev.kore.agentruntime.work

import dev.kore.agentruntime.result.GITHUB_ANSWER_BYTES
import dev.kore.agentruntime.result.GitHubTransport
import dev.kore.agentruntime.result.GitHubUnreachable
import org.slf4j.LoggerFactory
import tools.jackson.core.JacksonException
import tools.jackson.databind.JsonNode
import tools.jackson.databind.ObjectMapper
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.OutputStream
import java.time.Duration
import java.util.concurrent.Callable
import java.util.concurrent.ExecutionException
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException
import java.util.zip.ZipEntry
import java.util.zip.ZipInputStream
import java.util.zip.ZipOutputStream

private val TICKET_READ_LIMIT: Duration = Duration.ofSeconds(60)
private const val MILLIS_PER_SECOND = 1000L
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
private const val OK = 200
private const val NOT_FOUND = 404
private const val OVER_LIMIT_MESSAGE = "The answer of GitHub is over the limit of the service. The owner of agent-runtime raises the limit, then start the work again."

class GitHubTicketSources(
    private val api: GitHubTransport,
    private val source: GitHubTransport,
    private val owner: String,
    private val limit: Duration = TICKET_READ_LIMIT,
) : TicketSources {
    private val mapper = ObjectMapper()
    private val log = LoggerFactory.getLogger(GitHubTicketSources::class.java)
    private val reads = Executors.newCachedThreadPool { task -> Thread(task, "ticket-read").apply { isDaemon = true } }

    override fun read(ticket: Int): TicketSource = withinLimit { source(ticket, files = false) }

    override fun readFromTicketFiles(ticket: Int): TicketSource = withinLimit { source(ticket, files = true) }

    private fun withinLimit(reading: () -> TicketSource): TicketSource {
        val pending = reads.submit(Callable { reading() })
        try {
            return pending.get(limit.toNanos(), TimeUnit.NANOSECONDS)
        } catch (slow: TimeoutException) {
            pending.cancel(true)
            val text = limitText()
            log.warn("The read of the ticket did not end within the limit of {}, so the read is refused", text)
            throw SourceUnreadable(
                "The read of the ticket did not end within $text, which is the limit of the service. " +
                    "Nothing was counted and nothing started. Send the call again.",
            )
        } catch (failed: ExecutionException) {
            throw failed.cause ?: failed
        }
    }

    private fun limitText(): String =
        if (limit.toMillis() % MILLIS_PER_SECOND == 0L) "${limit.seconds} seconds" else "${limit.toMillis()} milliseconds"

    private fun source(
        ticket: Int,
        files: Boolean,
    ): TicketSource {
        val issue = json("/repos/$REPO/issues/$ticket", TicketNotUsable())
        if (owner.isBlank() && personOf(issue.get("user"))) throw OwnerLoginNotSet()
        when {
            issue.path("state").asText() != "open" -> {
                log.warn("The issue is not open, so the ticket is not usable")
                throw TicketNotUsable()
            }
            issue.hasNonNull("pull_request") -> {
                log.warn("The issue is a pull request, so the ticket is not usable")
                throw TicketNotUsable()
            }
            !trusted(issue.get("user")) -> {
                log.warn("The issue author is not trusted, so the ticket is not usable")
                throw TicketNotUsable()
            }
        }
        val base = json("/repos/$REPO/commits/main").path("sha").asText()
        if (!COMMIT_ID.matches(base)) {
            log.warn("The base commit does not match the commit ID pattern, so the source is unreadable: base {}", sanitize(base))
            throw SourceUnreadable()
        }
        val zip = answer(source, "/$REPO/zip/$base")
        val body = issue.get("body")?.takeIf { it.isTextual }?.asText() ?: ""
        return TicketSource(
            title = text(issue, "title"),
            body = body,
            base = base,
            archive = archive(zip, ticket, if (files) TicketFiles.listedBy(body) else emptyList(), files),
            labels = issue.path("labels").values().mapNotNull { label -> label.path("name").takeIf { it.isTextual }?.asText() },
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
    ): String = node.get(field)?.takeIf { it.isTextual }?.asText() ?: run {
        log.warn("The field {} is missing or not text, so the source is unreadable", field)
        throw SourceUnreadable()
    }

    private fun json(
        path: String,
        notFound: RuntimeException = SourceUnreadable(),
    ): JsonNode {
        val node =
            try {
                mapper.readTree(answer(api, path, notFound))
            } catch (error: JacksonException) {
                log.warn("GitHub answered a body that is not JSON, so the source is unreadable: cause {}", error.javaClass.simpleName)
                throw SourceUnreadable()
            }
        if (!node.isObject) {
            log.warn("GitHub answered a JSON value that is not an object, so the source is unreadable")
            throw SourceUnreadable()
        }
        return node
    }

    private fun answer(
        transport: GitHubTransport,
        path: String,
        notFound: RuntimeException = SourceUnreadable(),
    ): ByteArray {
        val response =
            try {
                transport.send("GET", path, null)
            } catch (unreachable: GitHubUnreachable) {
                log.warn("GitHub could not be reached for a source of the ticket: cause {}: {}", unreachable.javaClass.simpleName, sanitize(unreachable.message ?: ""))
                throw SourceUnreadable(unreachable.message)
            }
        response.failure?.let { failure ->
            val retry = response.retry
            log.warn("A source of the ticket failed on the way to GitHub: cause {}: {}", failure.javaClass.simpleName, sanitize(failure.message ?: ""))
            if (retry) {
                throw SourceUnreadable(failure.message)
            } else {
                throw SourceUnreadable(OVER_LIMIT_MESSAGE, retry = false)
            }
        }
        if (response.status == NOT_FOUND) {
            log.warn("GitHub answered status 404 for a source of the ticket, so the source is not found")
            throw notFound
        }
        if (response.status != OK) {
            log.warn("GitHub answered status {} for a source of the ticket, so the source is unreadable", response.status)
            throw SourceUnreadable()
        }
        if (response.body.size > GITHUB_ANSWER_BYTES) {
            log.warn("GitHub answered a body of {} bytes over the limit of {}, so the source is unreadable", response.body.size, GITHUB_ANSWER_BYTES)
            throw SourceUnreadable(OVER_LIMIT_MESSAGE, retry = false)
        }
        return response.body
    }

    private fun archive(
        zip: ByteArray,
        ticket: Int,
        named: List<String>,
        files: Boolean,
    ): ByteArray {
        val out = ByteArrayOutputStream()
        try {
            ZipOutputStream(out).use { writer ->
                ZipInputStream(zip.inputStream()).use { reader ->
                    var entries = 0
                    var unpacked = 0L
                    var keptFiles = 0
                    var keptBytes = 0L
                    while (true) {
                        val entry = reader.nextEntry ?: break
                        val name = entry.name
                        refuse(name)
                        entries++
                        if (entries > ARCHIVE_ENTRIES) {
                            log.warn("The archive has more than {} entries, so the source is unreadable", ARCHIVE_ENTRIES)
                            throw SourceUnreadable()
                        }
                        val below = name.substringAfter('/', "")
                        val kept =
                            !entry.isDirectory &&
                                (below.startsWith("docs/") || CodeWay.sourceHolds(ticket, below) || TicketFiles.allows(named, below))
                        val keep = ByteArrayOutputStream()
                        val size =
                            if (kept) {
                                reader.copy(keep, DOC_BYTES)
                            } else {
                                reader.copy(OutputStream.nullOutputStream(), ARCHIVE_BYTES - unpacked)
                            }
                        if (kept && size > DOC_BYTES) {
                            log.warn("The file {} is {} bytes over the limit of {}, so the source is too large. A file of docs or of the section Files counts", sanitize(name), size, DOC_BYTES)
                            throw SourceTooLarge(files)
                        }
                        unpacked += size
                        if (unpacked > ARCHIVE_BYTES) {
                            log.warn("The archive unpacked to more than {} bytes, so the source is unreadable", ARCHIVE_BYTES)
                            throw SourceUnreadable()
                        }
                        if (!kept) continue
                        keptFiles++
                        keptBytes += size
                        when {
                            keptFiles > DOCS_FILES -> {
                                log.warn("The docs and the files of the section Files have {} files over the limit of {}, so the source is too large", keptFiles, DOCS_FILES)
                                throw SourceTooLarge(files)
                            }
                            keptBytes > DOCS_BYTES -> {
                                log.warn("The docs and the files of the section Files have {} bytes over the limit of {}, so the source is too large", keptBytes, DOCS_BYTES)
                                throw SourceTooLarge(files)
                            }
                        }
                        writer.putNextEntry(ZipEntry(name))
                        writer.write(keep.toByteArray())
                        writer.closeEntry()
                    }
                }
            }
        } catch (error: IOException) {
            log.warn("Processing the archive ZIP failed, so the source is unreadable: cause {}: {}", error.javaClass.simpleName, sanitize(error.message ?: ""))
            throw SourceUnreadable()
        }
        return out.toByteArray()
    }

    private fun refuse(name: String) {
        if (name.startsWith("/") || name.contains("..") || name.any { it.isISOControl() }) {
            log.warn("The archive entry name {} is forbidden, so the source is unreadable", sanitize(name))
            throw SourceUnreadable()
        }
    }

    private fun sanitize(value: String): String {
        val limited = if (value.length > 200) value.substring(0, 200) else value
        return limited.map { if (it.isISOControl()) '?' else it }.joinToString("")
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
