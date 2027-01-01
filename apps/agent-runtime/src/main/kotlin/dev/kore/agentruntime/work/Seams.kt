package dev.kore.agentruntime.work

import dev.kore.agentruntime.result.FileChange
import java.security.MessageDigest
import java.util.HexFormat

class TicketSource(
    val title: String,
    val body: String,
    val base: String,
    val archive: ByteArray,
    val labels: List<String> = emptyList(),
) {
    fun textSha256(): String = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest("$title\n$body".toByteArray()))
}

fun interface TicketSources {
    fun read(ticket: Int): TicketSource

    fun readFromTicketFiles(ticket: Int): TicketSource = read(ticket)
}

class TicketNotUsable : RuntimeException()

class OwnerLoginNotSet : RuntimeException()

class SourceUnreadable(message: String? = null, val retry: Boolean = true) : RuntimeException(message)

class SourceTooLarge(val files: Boolean = false) : RuntimeException()

sealed interface RelayState {
    data object Working : RelayState

    data object Waiting : RelayState

    data object NotStarted : RelayState

    data object Unreadable : RelayState

    data object TooLarge : RelayState

    class Ended(
        val changes: List<FileChange>,
    ) : RelayState
}

interface WorkRelay {
    fun start(
        sandbox: String,
        ticket: String,
        archive: ByteArray,
        run: Int = 1,
    ): RelayState

    fun read(
        sandbox: String,
        run: Int = 1,
    ): RelayState?

    fun close(
        sandbox: String,
        run: Int,
    )
}

class RelayFailed : RuntimeException()

class RelayRefused(val status: Int, val causeCode: String? = null) : RuntimeException()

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

class RelayErrored : RuntimeException()

enum class WorkState { WORKING, WAITING, CHECKED, REFUSED, FAILED }

data class WorkStatus(
    val ticket: Int,
    val state: WorkState,
    val code: String?,
    val digest: String?,
    val path: String? = null,
)

data class ClosedWork(
    val ticket: Int,
    val state: WorkState,
    val code: String?,
)

interface TicketWork {
    fun call(
        sandbox: String,
        ticket: Int,
        files: Boolean = false,
        furtherTickets: Boolean = false,
        refusedCodes: Boolean = false,
        admit: (TicketSource) -> Unit = {},
        beforeStart: () -> Unit = {},
    ): WorkStatus

    fun close(
        sandbox: String,
        ticket: Int,
        files: Boolean = false,
    ): WorkStatus

    fun resultBytes(sandbox: String, admit: (Int) -> Unit = {}): ByteArray

    fun state(sandbox: String, ticket: Int): WorkStatus

    fun currentTicket(sandbox: String): Int? = null

    fun storedStatus(sandbox: String): WorkStatus? = null
}

class SandboxRefusesWork : RuntimeException()

class SecretInResult : RuntimeException()

class WorkBusy(val furtherTicket: Boolean = false) : RuntimeException()

class WorkTicketTaken : RuntimeException()

class WorkRecordUnreadable : RuntimeException()

class WorkRefused(val reason: WorkRefusal, val retry: Boolean = false, val causeCode: String? = null) : RuntimeException()

enum class WorkRefusal { CLAUDE_NOT_WAITING, SOURCE_REFUSED, RELAY_NOT_STARTED }

class WorkNoResult : RuntimeException()

class WorkNotStarted : RuntimeException()

class WorkNotHeld(ticket: Int, held: Int) : RuntimeException(
    "The agent sandbox holds the state of the ticket $held, not the ticket $ticket, so the state of the ticket $ticket is no longer available. " +
        "The ticket $ticket cannot be given again in this sandbox. Do not read the state of the ticket $ticket again; go on with the next ticket of the queue.",
)

class WorkRuns : RuntimeException()

class WorkResultUntaken : RuntimeException()

class WorkResultTaken : RuntimeException()

class WorkOtherTicket : RuntimeException()
