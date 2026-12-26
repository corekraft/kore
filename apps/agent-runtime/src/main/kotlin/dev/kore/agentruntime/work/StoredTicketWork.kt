package dev.kore.agentruntime.work

import dev.kore.agentruntime.result.DeletedFile
import dev.kore.agentruntime.result.FileChange
import dev.kore.agentruntime.result.ResultCheck
import dev.kore.agentruntime.result.ResultVerdict
import dev.kore.agentruntime.result.SecretForms
import dev.kore.agentruntime.result.WrittenFile
import java.io.ByteArrayInputStream
import java.nio.ByteBuffer
import java.nio.charset.CharacterCodingException
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardCopyOption
import java.security.MessageDigest
import java.util.Base64
import java.util.HexFormat
import java.util.zip.ZipInputStream
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

class StoredTicketWork(
    private val volume: Path,
    private val sources: TicketSources,
    private val relay: WorkRelay,
    private val warnOwner: (sandbox: String, text: String) -> Unit,
) : TicketWork {
    private val json = JsonMapper.builder().build()
    private val check = ResultCheck()

    @Synchronized
    override fun call(
        sandbox: String,
        ticket: Int,
    ): WorkStatus {
        val dir = dirOf(sandbox)
        val record = readWork(dir) ?: return startWork(sandbox, dir, ticket)
        if (record.code == SECRET && record.ticket != ticket) throw SandboxRefusesWork()
        if (record.ticket != ticket) throw WorkBusy()
        if (record.settled) return record.status()
        return settle(sandbox, dir, record, relay.read(sandbox)).status()
    }

    private fun startWork(
        sandbox: String,
        dir: Path,
        ticket: Int,
    ): WorkStatus {
        val source = sources.read(ticket)
        if (!COMMIT.matches(source.base)) throw TicketNotUsable()
        val paths = pathsOf(source.archive)
        val ticketText = "${source.title}\n${source.body}"
        val record = Record(ticket, source.base, sha(ticketText.toByteArray()), WorkState.WORKING, null, null)
        Files.createDirectories(dir)
        writeAtomic(dir.resolve(PATHS), paths.joinToString("\n").toByteArray())
        save(dir, record, null)
        val state = relay.start(sandbox, "${source.title}\n\n${source.body}", source.archive)
        return settle(sandbox, dir, record, state).status()
    }

    private fun settle(
        sandbox: String,
        dir: Path,
        record: Record,
        state: RelayState?,
    ): Record =
        when (state) {
            null -> finish(sandbox, dir, record.become(WorkState.FAILED, "WORK_LOST"), null)
            RelayState.Working -> finish(sandbox, dir, record.become(WorkState.WORKING, null), null)
            RelayState.Waiting -> finish(sandbox, dir, record.become(WorkState.WAITING, null), null)
            RelayState.NotStarted -> finish(sandbox, dir, record.become(WorkState.FAILED, "WORK_NOT_STARTED"), null)
            RelayState.Unreadable -> finish(sandbox, dir, record.become(WorkState.REFUSED, "RESULT_UNREADABLE"), null)
            RelayState.TooLarge -> finish(sandbox, dir, record.become(WorkState.REFUSED, "RESULT_TOO_LARGE"), null)
            is RelayState.Ended -> ended(sandbox, dir, record, state.changes)
        }

    private fun ended(
        sandbox: String,
        dir: Path,
        record: Record,
        changes: List<FileChange>,
    ): Record {
        if (changes.isEmpty()) return finish(sandbox, dir, record.become(WorkState.FAILED, "WORK_EMPTY"), null)
        refusalOf(changes, sourcePathsOf(dir))?.let { return finish(sandbox, dir, record.become(WorkState.REFUSED, it), null) }
        return when (val verdict = check.check(changes)) {
            is ResultVerdict.Refused ->
                finish(sandbox, dir, record.become(WorkState.REFUSED, verdict.refusal.name), null)
            is ResultVerdict.Accepted -> {
                val digest = digestOf(record, changes)
                val result = resultJson(record, digest, changes, verdict.namedToReader)
                finish(sandbox, dir, record.become(WorkState.CHECKED, null, digest), result)
            }
        }
    }

    private fun refusalOf(
        changes: List<FileChange>,
        sourcePaths: Set<String>,
    ): String? {
        val written = changes.filterIsInstance<WrittenFile>()
        return when {
            changes.any(SecretForms::foundIn) -> SECRET
            changes.any { !pathAllowed(it.path) } ||
                changes.any { it is DeletedFile && it.path !in sourcePaths } -> "RESULT_PATH"
            written.any { !textAllowed(it.content) } -> "RESULT_TEXT"
            written.any { it.mode != "100644" } -> "RESULT_MODE"
            else -> null
        }
    }

    private fun pathAllowed(path: String): Boolean {
        val lower = path.lowercase()
        return path.startsWith("docs/") &&
            path.endsWith(".md") &&
            !lower.startsWith("docs/agents/") &&
            lower.substringAfterLast('/') !in setOf("agents.md", "claude.md") &&
            path.codePoints().allMatch { plainCodePoint(it) }
    }

    private fun textAllowed(content: ByteArray): Boolean {
        val text =
            try {
                Charsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(content)).toString()
            } catch (failure: CharacterCodingException) {
                return false
            }
        return text.codePoints().allMatch { it == '\n'.code || it == '\t'.code || plainCodePoint(it) }
    }

    private fun plainCodePoint(code: Int): Boolean =
        !Character.isISOControl(code) && Character.getType(code) != Character.FORMAT.toInt()

    private fun finish(
        sandbox: String,
        dir: Path,
        next: Record,
        result: ByteArray?,
    ): Record {
        save(dir, next, result)
        if (next.code == SECRET) warnOwner(sandbox, OWNER)
        return next
    }

    private fun digestOf(
        record: Record,
        changes: List<FileChange>,
    ): String {
        val text = StringBuilder("${record.ticket}\n${record.base}\n")
        changes.sortedBy { it.path }.forEach { change ->
            when (change) {
                is WrittenFile -> text.append("${change.path}\u0000${change.mode}\u0000${sha(change.content)}\n")
                is DeletedFile -> text.append("${change.path}\u0000deleted\n")
            }
        }
        return sha(text.toString().toByteArray(Charsets.UTF_8))
    }

    private fun resultJson(
        record: Record,
        digest: String,
        changes: List<FileChange>,
        named: List<String>,
    ): ByteArray {
        val files =
            changes.sortedBy { it.path }.map { change ->
                when (change) {
                    is WrittenFile ->
                        mapOf(
                            "path" to change.path,
                            "mode" to change.mode,
                            "content" to Base64.getEncoder().encodeToString(change.content),
                        )
                    is DeletedFile -> mapOf("path" to change.path, "deleted" to true)
                }
            }
        return json.writeValueAsBytes(
            mapOf("ticket" to record.ticket, "base" to record.base, "digest" to digest, "files" to files, "named" to named),
        )
    }

    private fun save(
        dir: Path,
        record: Record,
        result: ByteArray?,
    ) {
        Files.createDirectories(dir)
        if (result == null) {
            Files.deleteIfExists(dir.resolve(RESULT))
        } else {
            writeAtomic(dir.resolve(RESULT), result)
        }
        writeAtomic(dir.resolve(WORK), json.writeValueAsBytes(record.toMap()))
    }

    private fun writeAtomic(
        file: Path,
        bytes: ByteArray,
    ) {
        val temp = Files.createTempFile(file.parent, file.fileName.toString(), ".tmp")
        Files.write(temp, bytes)
        Files.move(temp, file, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING)
    }

    private fun readWork(dir: Path): Record? {
        val file = dir.resolve(WORK)
        if (!Files.exists(file)) return null
        return try {
            parse(json.readTree(Files.readAllBytes(file)))
        } catch (failure: Exception) {
            throw IllegalStateException(
                "Cannot read `$file`. Fix or remove that file; no new work starts until it reads.",
                failure,
            )
        }
    }

    private fun parse(node: JsonNode): Record =
        Record(
            ticket = node.get("ticket").asInt(),
            base = node.get("base").asText(),
            ticketSha256 = node.get("ticketSha256").asText(),
            state = WorkState.valueOf(node.get("state").asText().uppercase()),
            code = node.get("code").takeUnless { it.isNull() }?.asText(),
            digest = node.get("digest").takeUnless { it.isNull() }?.asText(),
        )

    private fun dirOf(sandbox: String): Path {
        require(sandbox.isNotEmpty() && sandbox != "." && sandbox != ".." && '/' !in sandbox && '\\' !in sandbox) {
            "No sandbox named `$sandbox`. Pass a sandbox name with no slash and no dot segment."
        }
        return volume.resolve("work").resolve(sandbox)
    }

    private fun pathsOf(archive: ByteArray): List<String> {
        val names =
            ZipInputStream(ByteArrayInputStream(archive)).use { zip ->
                generateSequence { zip.nextEntry }.filter { !it.isDirectory }.map { it.name }.toList()
            }
        val tops = names.map { it.substringBefore('/', "") }.toSet()
        if (tops.size != 1 || tops.single().isEmpty() || names.any { '\n' in it || '\r' in it }) throw SourceUnreadable()
        return names.map { it.substringAfter('/') }
    }

    private fun sourcePathsOf(dir: Path): Set<String> {
        val file = dir.resolve(PATHS)
        return try {
            Files.readAllLines(file).toSet()
        } catch (failure: Exception) {
            throw IllegalStateException("Cannot read `$file`. Fix or remove that file; no result is checked until it reads.", failure)
        }
    }

    private fun sha(bytes: ByteArray): String = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes))

    private data class Record(
        val ticket: Int,
        val base: String,
        val ticketSha256: String,
        val state: WorkState,
        val code: String?,
        val digest: String?,
    ) {
        val settled: Boolean
            get() = state == WorkState.CHECKED || state == WorkState.REFUSED || state == WorkState.FAILED

        fun become(
            next: WorkState,
            nextCode: String?,
            nextDigest: String? = null,
        ): Record = copy(state = next, code = nextCode, digest = nextDigest)

        fun status(): WorkStatus = WorkStatus(ticket, state, code, digest)

        fun toMap(): Map<String, Any?> =
            mapOf(
                "ticket" to ticket,
                "base" to base,
                "ticketSha256" to ticketSha256,
                "state" to state.name.lowercase(),
                "code" to code,
                "digest" to digest,
            )
    }

    private companion object {
        const val SECRET = "RESULT_SECRET"
        const val WORK = "work.json"
        const val PATHS = "source-paths"
        const val RESULT = "result.json"
        const val OWNER = "end the sandbox, then end the session in the account settings"
        val COMMIT = Regex("[0-9a-f]{40}")
    }
}
