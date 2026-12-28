package dev.kore.agentruntime.work

import dev.kore.agentruntime.result.FileChange

class TicketSource(
    val title: String,
    val body: String,
    val base: String,
    val archive: ByteArray,
)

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

interface TicketWork {
    fun call(
        sandbox: String,
        ticket: Int,
        files: Boolean = false,
        furtherTickets: Boolean = false,
        beforeStart: () -> Unit = {},
    ): WorkStatus

    fun resultBytes(sandbox: String): ByteArray

    fun state(sandbox: String, ticket: Int): WorkStatus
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
