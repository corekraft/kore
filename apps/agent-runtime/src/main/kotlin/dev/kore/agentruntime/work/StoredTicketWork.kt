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
import org.slf4j.LoggerFactory
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

class StoredTicketWork(
    private val volume: Path,
    private val sources: TicketSources,
    private val relay: WorkRelay,
    private val refusedCodesOn: () -> Boolean = { false },
    private val warnOwner: (sandbox: String, text: String) -> Unit,
) : TicketWork {
    private val json = JsonMapper.builder().build()
    private val check = ResultCheck()
    private val log = LoggerFactory.getLogger(StoredTicketWork::class.java)

    @Synchronized
    override fun resultBytes(sandbox: String, admit: (Int) -> Unit): ByteArray {
        val dir = dirOf(sandbox)
        val record = readWork(dir) ?: throw WorkNotStarted()
        admit(record.ticket)
        if (record.state != WorkState.CHECKED) throw WorkNoResult()
        val resultFile = dir.resolve(RESULT)
        if (!Files.exists(resultFile)) throw WorkNoResult()
        val bytes = Files.readAllBytes(resultFile)
        if (record.ticket !in record.takenTickets) save(dir, record.copy(takenTickets = record.takenTickets + record.ticket), bytes)
        return bytes
    }

    @Synchronized
    override fun state(sandbox: String, ticket: Int): WorkStatus {
        val dir = dirOf(sandbox)
        val record = readWork(dir) ?: throw WorkNotStarted()
        if (record.ticket != ticket) throw WorkNotHeld(ticket, record.ticket)
        if (record.settled || record.code == NOT_STARTED) return record.status()
        val state = relay.read(sandbox, record.run)
        if (state == null && !record.confirmed) return record.status()
        return settle(sandbox, dir, record, state, record.files != null).status()
    }

    @Synchronized
    override fun currentTicket(sandbox: String): Int? = readWork(dirOf(sandbox))?.ticket

    @Synchronized
    override fun storedStatus(sandbox: String): WorkStatus? = readWork(dirOf(sandbox))?.status()

    @Synchronized
    override fun call(
        sandbox: String,
        ticket: Int,
        files: Boolean,
        furtherTickets: Boolean,
        admit: (TicketSource) -> Unit,
        beforeStart: () -> Unit,
    ): WorkStatus {
        val dir = dirOf(sandbox)
        val record = readWork(dir) ?: return startWork(sandbox, dir, ticket, null, FIRST_RUN, files, admit, beforeStart)
        if (record.code == SECRET && record.ticket != ticket) throw SecretInResult()
        if (record.closed.any { it.ticket == ticket }) throw WorkTicketTaken()
        if (record.ticket != ticket) {
            if (ticket in record.takenTickets) throw WorkTicketTaken()
            if (!furtherTickets || !record.released) throw WorkBusy(furtherTicket = furtherTickets)
            return startWork(sandbox, dir, ticket, record, record.run + 1, files, admit, beforeStart)
        }
        if (record.settled) return record.status()
        if (record.code == NOT_STARTED) {
            val notStarted = relay.read(sandbox, record.run)
            if (notStarted == null || notStarted == RelayState.NotStarted) {
                return startWork(sandbox, dir, ticket, record, record.run, files, admit, beforeStart)
            }
            return settle(sandbox, dir, record, notStarted, files).status()
        }
        val state = relay.read(sandbox, record.run)
        if (state == null && !record.confirmed) return startWork(sandbox, dir, ticket, record, record.run, files, admit, beforeStart)
        return settle(sandbox, dir, record, state, files).status()
    }

    @Synchronized
    override fun close(
        sandbox: String,
        ticket: Int,
        files: Boolean,
    ): WorkStatus {
        val dir = dirOf(sandbox)
        val record = readWork(dir) ?: throw WorkNotStarted()
        if (record.code == SECRET) throw SecretInResult()
        record.closed.firstOrNull { it.ticket == ticket }?.let { return WorkStatus(ticket, it.state, it.code, null) }
        if (ticket in record.takenTickets) throw WorkResultTaken()
        if (record.ticket != ticket) throw WorkOtherTicket()
        val current = refreshed(sandbox, dir, record, files)
        if (current.code == SECRET) throw SecretInResult()
        when (current.state) {
            WorkState.WORKING -> throw WorkRuns()
            WorkState.CHECKED -> throw WorkResultUntaken()
            WorkState.WAITING -> relay.close(sandbox, current.run)
            else -> Unit
        }
        val closed =
            current.copy(
                takenTickets = current.takenTickets + ticket,
                closed = current.closed + ClosedWork(ticket, current.state, current.code),
            )
        save(dir, closed, null)
        return closed.status()
    }

    private fun refreshed(
        sandbox: String,
        dir: Path,
        record: Record,
        files: Boolean,
    ): Record {
        if (record.settled) return record
        val state = relay.read(sandbox, record.run)
        if (record.code == NOT_STARTED && (state == null || state == RelayState.NotStarted)) return record
        return settle(sandbox, dir, record, state, files)
    }

    private fun startWork(
        sandbox: String,
        dir: Path,
        ticket: Int,
        previous: Record?,
        run: Int,
        files: Boolean,
        admit: (TicketSource) -> Unit,
        beforeStart: () -> Unit,
    ): WorkStatus {
        val source = if (files) sources.readFromTicketFiles(ticket) else sources.read(ticket)
        admit(source)
        if (!COMMIT.matches(source.base)) {
            log.warn("The source base commit does not match the commit ID pattern, so the ticket is not usable: base {}", sanitize(source.base))
            throw TicketNotUsable()
        }
        val named = if (files) TicketFiles.checkedBy(source.body).ifEmpty { null } else null
        val paths = pathsOf(source.archive)
        val ticketText = "${source.title}\n${source.body}"
        val record = Record(ticket, source.base, sha(ticketText.toByteArray()), WorkState.WORKING, null, null, false, run, previous?.takenTickets ?: emptySet(), named, closed = previous?.closed ?: emptyList())
        Files.createDirectories(dir)
        val pathsBefore = if (Files.exists(dir.resolve(PATHS))) Files.readAllBytes(dir.resolve(PATHS)) else null
        val resultBefore = if (Files.exists(dir.resolve(RESULT))) Files.readAllBytes(dir.resolve(RESULT)) else null
        writeAtomic(dir.resolve(PATHS), paths.joinToString("\n").toByteArray())
        save(dir, record, null)
        runBeforeStart(dir, previous, pathsBefore, resultBefore, beforeStart)
        val state =
            try {
                relay.start(sandbox, "${source.title}\n\n${source.body}", source.archive, run)
            } catch (refused: RelayRefused) {
                refuse(dir, previous, pathsBefore, resultBefore, refusalOf(refused))
            } catch (errored: RelayErrored) {
                relay.read(sandbox, run) ?: refuse(dir, previous, pathsBefore, resultBefore, relayNotStarted())
            }
        return settle(sandbox, dir, record, state, files).status()
    }

    private fun runBeforeStart(
        dir: Path,
        previous: Record?,
        pathsBefore: ByteArray?,
        resultBefore: ByteArray?,
        beforeStart: () -> Unit,
    ) {
        try {
            beforeStart()
        } catch (refusal: Exception) {
            restore(dir, previous, pathsBefore, resultBefore)
            throw refusal
        }
    }

    private fun refusalOf(refused: RelayRefused): WorkRefused {
        val reason =
            when (refused.status) {
                BUSY -> WorkRefusal.CLAUDE_NOT_WAITING
                BAD_SOURCE, TOO_LARGE_SOURCE -> WorkRefusal.SOURCE_REFUSED
                else -> WorkRefusal.RELAY_NOT_STARTED
            }
        if (!refusedCodesOn()) return WorkRefused(reason)
        return when (reason) {
            WorkRefusal.CLAUDE_NOT_WAITING -> {
                val code = refused.causeCode?.takeIf { it in KNOWN_RELAY_CAUSES } ?: CAUSE_UNKNOWN
                WorkRefused(reason, retry = code in RETRY_CAUSES, causeCode = code)
            }
            WorkRefusal.SOURCE_REFUSED -> WorkRefused(reason, causeCode = CAUSE_SOURCE_REFUSED)
            WorkRefusal.RELAY_NOT_STARTED -> relayNotStarted()
        }
    }

    private fun relayNotStarted(): WorkRefused =
        if (refusedCodesOn()) {
            WorkRefused(WorkRefusal.RELAY_NOT_STARTED, causeCode = CAUSE_RELAY_NOT_STARTED)
        } else {
            WorkRefused(WorkRefusal.RELAY_NOT_STARTED)
        }

    private fun refuse(
        dir: Path,
        previous: Record?,
        pathsBefore: ByteArray?,
        resultBefore: ByteArray?,
        refusal: WorkRefused,
    ): Nothing {
        restore(dir, previous, pathsBefore, resultBefore)
        throw refusal
    }

    private fun restore(
        dir: Path,
        previous: Record?,
        pathsBefore: ByteArray?,
        resultBefore: ByteArray?,
    ) {
        if (previous != null && (previous.confirmed || previous.takenTickets.isNotEmpty()) && pathsBefore != null) {
            save(dir, previous, resultBefore)
            writeAtomic(dir.resolve(PATHS), pathsBefore)
        } else {
            Files.deleteIfExists(dir.resolve(WORK))
            Files.deleteIfExists(dir.resolve(PATHS))
        }
    }

    private fun settle(
        sandbox: String,
        dir: Path,
        record: Record,
        state: RelayState?,
        files: Boolean,
    ): Record {
        if (state == null) return finish(sandbox, dir, record.become(WorkState.FAILED, "WORK_LOST"), null)
        val known = record.copy(confirmed = true)
        return when (state) {
            RelayState.Working -> finish(sandbox, dir, known.become(WorkState.WORKING, null), null)
            RelayState.Waiting -> finish(sandbox, dir, known.become(WorkState.WAITING, null), null)
            RelayState.NotStarted -> finish(sandbox, dir, known.become(WorkState.FAILED, NOT_STARTED), null)
            RelayState.Unreadable -> finish(sandbox, dir, known.become(WorkState.REFUSED, "RESULT_UNREADABLE"), null)
            RelayState.TooLarge -> finish(sandbox, dir, known.become(WorkState.REFUSED, "RESULT_TOO_LARGE"), null)
            is RelayState.Ended -> ended(sandbox, dir, known, state.changes, files)
        }
    }

    private fun ended(
        sandbox: String,
        dir: Path,
        record: Record,
        changes: List<FileChange>,
        files: Boolean,
    ): Record {
        if (changes.isEmpty()) return finish(sandbox, dir, record.become(WorkState.FAILED, "WORK_EMPTY"), null)
        refusalOf(if (files) record else record.copy(files = null), changes, sourcePathsOf(dir))?.let {
            return finish(sandbox, dir, record.become(WorkState.REFUSED, it.code, nextPath = it.path), null)
        }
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
        record: Record,
        changes: List<FileChange>,
        sourcePaths: Set<String>,
    ): Refusal? {
        val written = changes.filterIsInstance<WrittenFile>()
        val outside =
            changes.firstOrNull { change ->
                !allowedBy(record, change.path) ||
                    (change is DeletedFile && (CodeWay.holds(record.ticket) || change.path !in sourcePaths))
            }
        return when {
            changes.any(SecretForms::foundIn) -> Refusal(SECRET)
            outside != null -> Refusal("RESULT_PATH", outside.path.takeIf { record.files != null && TicketFiles.nameable(outside.path) })
            written.any { !textAllowed(it.content) } -> Refusal("RESULT_TEXT")
            written.any { it.mode != "100644" } -> Refusal("RESULT_MODE")
            else -> null
        }
    }

    private fun allowedBy(
        record: Record,
        path: String,
    ): Boolean = record.files?.let { TicketFiles.permits(it, path) } ?: pathAllowed(record.ticket, path)

    private fun pathAllowed(
        ticket: Int,
        path: String,
    ): Boolean {
        if (CodeWay.holds(ticket)) return CodeWay.changes(ticket, path)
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
        !Character.isISOControl(code) &&
            Character.getType(code) !in UNPLAIN_TYPES &&
            code !in UNPLAIN_CODES &&
            code !in UNPLAIN_RANGE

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
            log.warn("The work record is corrupted: file {} class {}", file, failure.javaClass.simpleName)
            throw WorkRecordUnreadable()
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
            confirmed = node.get("confirmed")?.asBoolean() ?: false,
            files = node.get("files")?.takeUnless { it.isNull }?.let { array -> (0 until array.size()).map { array.get(it).asText() } },
            path = node.get("path")?.takeUnless { it.isNull }?.asText(),
            run = node.get("run")?.asInt() ?: FIRST_RUN,
            takenTickets = node.get("takenTickets")?.values()?.map { it.asInt() }?.toSet() ?: emptySet(),
            closed = node.get("closed")?.values()?.map { parseClosed(it) } ?: emptyList(),
        )

    private fun parseClosed(node: JsonNode): ClosedWork =
        ClosedWork(
            ticket = node.get("ticket").asInt(),
            state = WorkState.valueOf(node.get("state").asText().uppercase()),
            code = node.get("code").takeUnless { it.isNull() }?.asText(),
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
        when {
            tops.size != 1 -> {
                log.warn("The archive has {} top-level directories instead of 1, so the source is unreadable: tops {}", tops.size, tops.map { sanitize(it) })
                throw SourceUnreadable()
            }
            tops.single().isEmpty() -> {
                log.warn("The archive top-level directory name is empty, so the source is unreadable")
                throw SourceUnreadable()
            }
            names.any { '\n' in it || '\r' in it } -> {
                val problemNames = names.filter { '\n' in it || '\r' in it }.map { sanitize(it) }
                log.warn("The archive entry names contain forbidden characters, so the source is unreadable: names {}", problemNames)
                throw SourceUnreadable()
            }
        }
        return names.map { it.substringAfter('/') }
    }

    private fun sourcePathsOf(dir: Path): Set<String> {
        val file = dir.resolve(PATHS)
        return try {
            Files.readAllLines(file).toSet()
        } catch (failure: Exception) {
            log.warn("The source paths are corrupted: file {} class {}", file, failure.javaClass.simpleName)
            throw WorkRecordUnreadable()
        }
    }

    private fun sha(bytes: ByteArray): String = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes))

    private fun sanitize(value: String): String {
        val limited = if (value.length > 200) value.substring(0, 200) else value
        return limited.map { if (it.isISOControl()) '?' else it }.joinToString("")
    }

    private data class Refusal(
        val code: String,
        val path: String? = null,
    )

    private data class Record(
        val ticket: Int,
        val base: String,
        val ticketSha256: String,
        val state: WorkState,
        val code: String?,
        val digest: String?,
        val confirmed: Boolean,
        val run: Int = FIRST_RUN,
        val takenTickets: Set<Int> = emptySet(),
        val files: List<String>? = null,
        val path: String? = null,
        val closed: List<ClosedWork> = emptyList(),
    ) {
        val settled: Boolean
            get() =
                state == WorkState.CHECKED ||
                    state == WorkState.REFUSED ||
                    (state == WorkState.FAILED && code != NOT_STARTED)

        val takenResult: Boolean
            get() = state == WorkState.CHECKED && ticket in takenTickets

        val released: Boolean
            get() = takenResult || closed.any { it.ticket == ticket }

        fun become(
            next: WorkState,
            nextCode: String?,
            nextDigest: String? = null,
            nextPath: String? = null,
        ): Record = copy(state = next, code = nextCode, digest = nextDigest, path = nextPath)

        fun status(): WorkStatus = WorkStatus(ticket, state, code, digest, path)

        fun toMap(): Map<String, Any?> =
            mapOf(
                "ticket" to ticket,
                "base" to base,
                "ticketSha256" to ticketSha256,
                "state" to state.name.lowercase(),
                "code" to code,
                "digest" to digest,
                "confirmed" to confirmed,
                "files" to files,
                "path" to path,
                "run" to run,
                "takenTickets" to takenTickets.sorted(),
                "closed" to closed.map { mapOf("ticket" to it.ticket, "state" to it.state.name.lowercase(), "code" to it.code) },
            )
    }

    private companion object {
        const val SECRET = "RESULT_SECRET"
        const val NOT_STARTED = "WORK_NOT_STARTED"
        const val FIRST_RUN = 1
        const val BUSY = 409
        const val BAD_SOURCE = 400
        const val TOO_LARGE_SOURCE = 413
        const val CAUSE_SOURCE_REFUSED = "SOURCE_REFUSED"
        const val CAUSE_RELAY_NOT_STARTED = "RELAY_NOT_STARTED"
        const val CAUSE_UNKNOWN = "RELAY_CAUSE_UNKNOWN"
        val RETRY_CAUSES = setOf("CLAUDE_WORKING", "INPUT_LINE_NOT_EMPTY")
        val KNOWN_RELAY_CAUSES =
            setOf(
                "CLAUDE_WORKING",
                "INPUT_LINE_NOT_EMPTY",
                "OPEN_DIALOG",
                "NO_CLAUDE_CODE",
                "WRONG_FOLDER",
                "FOLDER_UNREADABLE",
                "TERMINAL_NO_ANSWER",
                "RUN_OPEN",
                "RUN_REPLACED",
                "RUN_TAKEN",
            )
        val UNPLAIN_TYPES =
            setOf(
                Character.FORMAT,
                Character.LINE_SEPARATOR,
                Character.PARAGRAPH_SEPARATOR,
                Character.PRIVATE_USE,
                Character.UNASSIGNED,
            ).map { it.toInt() }.toSet()
        val UNPLAIN_CODES = setOf(0x115F, 0x1160, 0x3164, 0xFFA0)
        val UNPLAIN_RANGE = 0xE0100..0xE01EF
        const val WORK = "work.json"
        const val PATHS = "source-paths"
        const val RESULT = "result.json"
        const val OWNER = "end the sandbox, then end the session in the account settings"
        val COMMIT = Regex("[0-9a-f]{40}")
    }
}
