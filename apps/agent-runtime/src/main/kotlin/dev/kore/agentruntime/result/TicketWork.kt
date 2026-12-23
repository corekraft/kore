package dev.kore.agentruntime.result

import dev.kore.agentruntime.sandbox.OwnerNotice
import dev.kore.agentruntime.sandbox.PromptPort
import dev.kore.agentruntime.sandbox.SandboxState
import dev.kore.agentruntime.sandbox.SandboxView
import org.slf4j.LoggerFactory
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.withLock

enum class WorkPhase {
    WORKING,
    WAITING_FOR_OWNER,
    NOT_STARTED,
    DONE,
    REFUSED,
}

data class WorkView(
    val ticket: Int,
    val state: WorkPhase,
    val link: String? = null,
    val refusal: String? = null,
)

enum class WorkRefusal(val nextStep: String) {
    SANDBOX_NOT_MARKED("This agent sandbox has no mark for sign-in. Start an agent sandbox with signIn."),
    SANDBOX_NOT_HELD("The agent sandbox is not held. Resume it, or start a new one."),
    SANDBOX_ENDS_SOON("The agent sandbox ends soon and takes no new ticket. Start a new one."),
    SANDBOX_TAKES_NO_TICKETS("A result of this agent sandbox held a secret. End it and start a new one."),
    ANOTHER_TICKET_OPEN("Another ticket of this agent sandbox is open. Send this number when that one is done."),
    SANDBOX_BUSY("The sandbox does not take this number now. Ask the owner to look at its terminal, then send again."),
    SANDBOX_NOT_ANSWERING("The agent sandbox did not answer. Wait a minute, then send the number again."),
    SOURCE_NOT_READ("GitHub did not give the source. Wait some minutes, then send the number again."),
    SOURCE_TOO_LARGE("The source of main is too large for the sandbox. Report this to the owner of agent-runtime."),
    HOLDING_NOT_SET("No holding repository or GitHub App is set. Ask the owner of agent-runtime to set them."),
    WORK_NOT_KNOWN("The sandbox holds work of this ticket that the service has no record of. Start a new one."),
}

class WorkRefused(
    val code: String,
    message: String,
) : RuntimeException(message)

interface WorkSandboxes {
    fun countAsWork(sandboxId: String)

    fun isGone(sandboxId: String): Boolean
}

data class WorkRecord(
    val suborg: String,
    val sandboxId: String,
    val base: String,
    val view: WorkView,
)

class WorkRecords : PromptPort {
    private val works = ConcurrentHashMap<Pair<String, Int>, WorkRecord>()
    private val closed = ConcurrentHashMap.newKeySet<String>()

    override fun isOpen(sandboxId: String): Boolean =
        openWorks().any { it.sandboxId == sandboxId && it.view.state == WorkPhase.WAITING_FOR_OWNER }

    fun openWorks(): List<WorkRecord> =
        works.values.filter { it.view.state == WorkPhase.WORKING || it.view.state == WorkPhase.WAITING_FOR_OWNER }

    fun pendingWorks(): List<WorkRecord> =
        works.values.filter { it.view.state != WorkPhase.DONE && it.view.state != WorkPhase.REFUSED }

    fun of(
        sandboxId: String,
        ticket: Int,
    ): WorkRecord? = works[sandboxId to ticket]

    fun keep(record: WorkRecord) {
        works[record.sandboxId to record.view.ticket] = record
    }

    fun takesNoMore(sandboxId: String): Boolean = sandboxId in closed

    fun close(sandboxId: String) {
        closed += sandboxId
    }

    fun drop(sandboxId: String) {
        works.keys.removeIf { it.first == sandboxId }
        closed -= sandboxId
    }
}

fun interface TicketCalls {
    fun give(
        sandbox: SandboxView,
        number: Int,
    ): WorkView
}

class TicketWork(
    private val tickets: TicketReader,
    private val source: SourceReader,
    private val relay: RelayClient,
    private val push: HoldingPush,
    private val notice: OwnerNotice,
    private val records: WorkRecords,
    private val holdingRepository: String,
    private val sandboxes: WorkSandboxes,
    private val requireHolding: () -> Unit = {},
) : TicketCalls {
    private val log = LoggerFactory.getLogger(TicketWork::class.java)
    private val locks = ConcurrentHashMap<String, ReentrantLock>()

    override fun give(
        sandbox: SandboxView,
        number: Int,
    ): WorkView =
        locked(sandbox.id) {
            if (!sandbox.signIn) refuse(WorkRefusal.SANDBOX_NOT_MARKED)
            val known = records.of(sandbox.id, number)
            if (known != null && known.view.state != WorkPhase.NOT_STARTED) return@locked known.view
            requireFree(sandbox)
            when (relay.state(sandbox.id, number)) {
                WorkState.Unknown, WorkState.NotStarted -> start(sandbox, number)
                WorkState.AskAgain -> refuse(WorkRefusal.SANDBOX_NOT_ANSWERING)
                else -> working(known ?: refuse(WorkRefusal.WORK_NOT_KNOWN))
            }
        }

    fun takeResults() =
        records.pendingWorks().forEach { record ->
            try {
                locked(record.sandboxId) { take(record) }
            } catch (failed: RuntimeException) {
                log.warn("The result of the agent sandbox {} is taken later: {}", record.sandboxId, failed.message)
            }
        }

    private fun requireFree(sandbox: SandboxView) {
        if (sandbox.state != SandboxState.HELD) refuse(WorkRefusal.SANDBOX_NOT_HELD)
        if (records.takesNoMore(sandbox.id)) refuse(WorkRefusal.SANDBOX_TAKES_NO_TICKETS)
        if (records.openWorks().any { it.sandboxId == sandbox.id }) refuse(WorkRefusal.ANOTHER_TICKET_OPEN)
        if (!sandbox.takesNewTickets) refuse(WorkRefusal.SANDBOX_ENDS_SOON)
    }

    private fun start(
        sandbox: SandboxView,
        number: Int,
    ): WorkView {
        requireHolding()
        val ticket =
            when (val read = tickets.read(number, sandbox.product)) {
                is TicketRead.Refused -> throw WorkRefused(read.refusal.name, read.refusal.nextStep)
                is TicketRead.Ticket -> read
            }
        val main = source.read() ?: refuse(WorkRefusal.SOURCE_NOT_READ)
        val sent = WorkRecord(sandbox.suborg, sandbox.id, main.commit, WorkView(number, WorkPhase.NOT_STARTED))
        records.keep(sent)
        return when (relay.start(sandbox.id, number, textOf(ticket), main.tarGz)) {
            WorkState.Busy -> refuse(WorkRefusal.SANDBOX_BUSY)
            WorkState.SourceTooLarge -> refuse(WorkRefusal.SOURCE_TOO_LARGE)
            WorkState.AskAgain, WorkState.Unknown -> refuse(WorkRefusal.SANDBOX_NOT_ANSWERING)
            WorkState.NotStarted -> sent.view
            else -> working(sent)
        }
    }

    private fun textOf(ticket: TicketRead.Ticket): String =
        (listOf("# ${ticket.title}", ticket.body) + ticket.comments.map { "## Comment\n\n$it" })
            .joinToString("\n\n")

    private fun working(record: WorkRecord): WorkView {
        val view = show(record, WorkPhase.WORKING)
        sandboxes.countAsWork(record.sandboxId)
        return view
    }

    private fun take(record: WorkRecord) {
        val id = record.sandboxId
        if (sandboxes.isGone(id)) return records.drop(id)
        val number = record.view.ticket
        val state = relay.state(id, number)
        val started = state is WorkState.Working || state is WorkState.Waiting || state is WorkState.Ended
        if (started && record.view.state == WorkPhase.NOT_STARTED) sandboxes.countAsWork(id)
        when (state) {
            WorkState.Working -> show(record, WorkPhase.WORKING)
            is WorkState.Waiting -> {
                show(record, WorkPhase.WAITING_FOR_OWNER)
                notice.tell(
                    record.suborg,
                    id,
                    "The agent sandbox $id waits for the owner on ticket $number, wait ${state.wait}. " +
                        "Open its terminal.",
                )
            }
            is WorkState.Ended -> settle(record, state.changes)
            WorkState.TooLarge -> refused(record, ResultRefusal.RESULT_TOO_LARGE.name)
            WorkState.Unreadable -> refused(record, "RESULT_UNREADABLE")
            WorkState.NotStarted, WorkState.Unknown -> show(record, WorkPhase.NOT_STARTED)
            WorkState.Busy, WorkState.AskAgain, WorkState.SourceTooLarge -> Unit
        }
    }

    private fun settle(
        record: WorkRecord,
        changes: List<FileChange>,
    ) {
        val number = record.view.ticket
        when (val outcome = push.push(number, record.base, changes) { source.file(record.base, it) }) {
            is PushOutcome.Pushed -> {
                val link = "https://github.com/$holdingRepository/commit/${outcome.commit}"
                records.keep(record.copy(view = WorkView(number, WorkPhase.DONE, link = link)))
            }
            is PushOutcome.Refused -> {
                refused(record, outcome.refusal.name)
                if (outcome.refusal == ResultRefusal.RESULT_SECRET) closeForSecret(record)
            }
        }
    }

    private fun closeForSecret(record: WorkRecord) {
        val id = record.sandboxId
        records.close(id)
        notice.tell(
            record.suborg,
            id,
            "The result of ticket ${record.view.ticket} from the agent sandbox $id holds a secret. " +
                "Nothing was pushed. End the sandbox, and end its session in the account settings.",
        )
    }

    private fun refused(
        record: WorkRecord,
        code: String,
    ) {
        records.keep(record.copy(view = WorkView(record.view.ticket, WorkPhase.REFUSED, refusal = code)))
    }

    private fun show(
        record: WorkRecord,
        phase: WorkPhase,
    ): WorkView {
        val view = WorkView(record.view.ticket, phase)
        records.keep(record.copy(view = view))
        return view
    }

    private fun refuse(refusal: WorkRefusal): Nothing = throw WorkRefused(refusal.name, refusal.nextStep)

    private fun <T> locked(
        sandboxId: String,
        block: () -> T,
    ): T = locks.computeIfAbsent(sandboxId) { ReentrantLock() }.withLock(block)
}
