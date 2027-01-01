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

enum class TicketCause { NOT_OPEN, PULL_REQUEST, AUTHOR_NOT_TRUSTED, NOT_USABLE }

class TicketNotUsable(val reason: TicketCause = TicketCause.NOT_USABLE) : RuntimeException()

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

enum class RelayCause { BUSY, BAD_SOURCE, TOO_LARGE_SOURCE, CLIENT_ERROR, SERVER_ERROR }

fun relayCause(status: Int): RelayCause =
    when (status) {
        400 -> RelayCause.BAD_SOURCE
        409 -> RelayCause.BUSY
        413 -> RelayCause.TOO_LARGE_SOURCE
        500 -> RelayCause.SERVER_ERROR
        else -> RelayCause.CLIENT_ERROR
    }

class RelayFailed : RuntimeException()

class RelayRefused(val status: Int) : RuntimeException()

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

class WorkRefused(val reason: WorkRefusal) : RuntimeException()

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
