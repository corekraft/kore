package dev.kore.agentruntime.result

import dev.kore.agentruntime.sandbox.NoticeKind
import dev.kore.agentruntime.sandbox.OwnerNotice
import dev.kore.agentruntime.sandbox.PromptPort
import dev.kore.agentruntime.sandbox.SandboxState
import dev.kore.agentruntime.sandbox.SandboxView
import org.slf4j.LoggerFactory
import java.io.IOException
import java.time.Clock
import java.time.Instant
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.withLock

enum class WorkPhase {
    WORKING,
    WAITING_FOR_OWNER,
    STARTING,
    NOT_STARTED,
    DONE,
    REFUSED,
    INTERRUPTED,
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
    TICKET_HOLDS_SECRET(
        "The ticket or a comment holds a value that looks like a credential, so no work starts. " +
            "Revoke it and remove it from the ticket, then send the number again.",
    ),
    SOURCE_NOT_READ("GitHub did not give the source. Wait some minutes, then send the number again."),
    SOURCE_TOO_LARGE("The source of main is too large for the sandbox. Report this to the owner of agent-runtime."),
    HOLDING_NOT_SET("No holding repository or GitHub App is set. Ask the owner of agent-runtime to set them."),
    WORK_STATE_NOT_SAVED("The service cannot save the state of the work, so none starts. Report this to the owner."),
    WORK_NOT_KNOWN("The sandbox holds work of this ticket that the service has no record of. Start a new one."),
}

class WorkRefused(
    val code: String,
    message: String,
) : RuntimeException(message)

enum class WorkInterruption(val notice: (ticket: Int) -> NoticeKind) {
    SANDBOX_ENDED(NoticeKind::TicketEndedWithSandbox),
    RELAY_HOLDS_NO_WORK(NoticeKind::TicketLostBySandbox),
}

interface WorkSandboxes {
    fun countAsWork(sandboxId: String)

    fun isGone(sandboxId: String): Boolean
}

data class WorkRecord(
    val suborg: String,
    val sandboxId: String,
    val base: String,
    val view: WorkView,
    val startedAt: Instant = Instant.EPOCH,
    val updatedAt: Instant = Instant.EPOCH,
    val requestKey: String? = null,
)

private const val RESULT_UNREADABLE = "RESULT_UNREADABLE"
private val ENDED_PHASES = setOf(WorkPhase.DONE, WorkPhase.REFUSED, WorkPhase.INTERRUPTED)

class WorkRecords(
    private val store: WorkStore = MemoryWorkStore(),
    private val clock: Clock = Clock.systemUTC(),
) : PromptPort {
    private val log = LoggerFactory.getLogger(WorkRecords::class.java)
    private val works = ConcurrentHashMap<Pair<String, Int>, WorkRecord>()
    private val fromBeforeTheStart = ConcurrentHashMap.newKeySet<Pair<String, Int>>()
    private var damage: String? = null

    init {
        try {
            store.load().forEach { works[keyOf(it)] = it }
            fromBeforeTheStart += works.keys
        } catch (damaged: WorkStateDamaged) {
            damage = damaged.message
            log.error(damaged.message)
        }
    }

    override fun isOpen(sandboxId: String): Boolean =
        openWorks().any { it.sandboxId == sandboxId && it.view.state == WorkPhase.WAITING_FOR_OWNER }

    fun requireReadable() {
        damage?.let { throw WorkRefused("WORK_STATE_DAMAGED", it) }
    }

    fun openWorks(): List<WorkRecord> =
        works.values.filter { it.view.state == WorkPhase.WORKING || it.view.state == WorkPhase.WAITING_FOR_OWNER }

    fun pendingWorks(): List<WorkRecord> = works.values.filter { it.view.state !in ENDED_PHASES }

    fun of(
        sandboxId: String,
        ticket: Int,
    ): WorkRecord? = works[sandboxId to ticket]

    fun isFromBeforeTheStart(record: WorkRecord): Boolean = keyOf(record) in fromBeforeTheStart

    fun takesNoMore(sandboxId: String): Boolean =
        works.values.any { it.sandboxId == sandboxId && it.view.refusal == ResultRefusal.RESULT_SECRET.name }

    fun keep(record: WorkRecord) {
        val now = clock.instant()
        val before = works[keyOf(record)]
        val stamped = record.copy(startedAt = before?.startedAt ?: now, updatedAt = now)
        write(works + (keyOf(record) to stamped))
        works[keyOf(record)] = stamped
    }

    fun forget(record: WorkRecord) {
        write(works - keyOf(record))
        works.remove(keyOf(record))
    }

    private fun keyOf(record: WorkRecord) = record.sandboxId to record.view.ticket

    @Synchronized
    private fun write(next: Map<Pair<String, Int>, WorkRecord>) {
        requireReadable()
        try {
            store.save(next.values.toList())
        } catch (failed: IOException) {
            log.warn("The state of the work cannot be saved: {}", failed.message)
            val refusal = WorkRefusal.WORK_STATE_NOT_SAVED
            throw WorkRefused(refusal.name, refusal.nextStep)
        }
    }
}

fun interface TicketCalls {
    fun give(
        sandbox: SandboxView,
        number: Int,
        requestKey: String?,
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
        requestKey: String?,
    ): WorkView =
        locked(sandbox.id) {
            records.requireReadable()
            if (!sandbox.signIn) refuse(WorkRefusal.SANDBOX_NOT_MARKED)
            val known = records.of(sandbox.id, number)
            val unanswered = known?.view?.state == WorkPhase.STARTING || known?.view?.state == WorkPhase.NOT_STARTED
            if (known != null && !unanswered) return@locked known.view
            requireFree(sandbox)
            val repeated = known?.takeIf { requestKey == null || requestKey == it.requestKey }
            when (relay.state(sandbox.id, number)) {
                WorkState.Unknown ->
                    when {
                        known != null && wasCutOff(known) -> interrupt(known, WorkInterruption.RELAY_HOLDS_NO_WORK)
                        repeated?.view?.state == WorkPhase.NOT_STARTED -> repeated.view
                        else -> start(sandbox, number, requestKey)
                    }
                WorkState.NotStarted ->
                    repeated?.let { show(it, WorkPhase.NOT_STARTED) } ?: start(sandbox, number, requestKey)
                WorkState.AskAgain -> refuse(WorkRefusal.SANDBOX_NOT_ANSWERING)
                else -> working(known ?: refuse(WorkRefusal.WORK_NOT_KNOWN))
            }
        }

    fun takeResults() =
        records.pendingWorks().forEach { record ->
            try {
                locked(record.sandboxId) { records.of(record.sandboxId, record.view.ticket)?.let(::take) }
            } catch (failed: RuntimeException) {
                log.warn("The result of the agent sandbox {} is taken later: {}", record.sandboxId, failed.message)
            }
        }

    fun readLast(sandboxId: String): Boolean {
        records.requireReadable()
        val lock = lockOf(sandboxId)
        if (!lock.tryLock()) {
            log.warn("The last results of the agent sandbox {} are not read, because a sweep takes them now.", sandboxId)
            return false
        }
        return try {
            records.pendingWorks().filter { it.sandboxId == sandboxId }.map(::readOnce).all { it }
        } finally {
            lock.unlock()
        }
    }

    private fun readOnce(record: WorkRecord): Boolean {
        when (val state = relay.state(record.sandboxId, record.view.ticket)) {
            is WorkState.Ended -> settle(record, state.changes)
            WorkState.TooLarge -> refused(record, ResultRefusal.RESULT_TOO_LARGE.name)
            WorkState.Unreadable -> refused(record, RESULT_UNREADABLE)
            WorkState.Busy, WorkState.AskAgain, WorkState.SourceTooLarge -> return false
            WorkState.Working, is WorkState.Waiting, WorkState.NotStarted, WorkState.Unknown -> Unit
        }
        return true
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
        requestKey: String?,
    ): WorkView {
        requireHolding()
        val ticket =
            when (val read = tickets.read(number, sandbox.product)) {
                is TicketRead.Refused -> throw WorkRefused(read.refusal.name, read.refusal.nextStep)
                is TicketRead.Ticket -> read
            }
        val text = textOf(ticket)
        if (SecretForms.foundIn(text.toByteArray())) refuse(WorkRefusal.TICKET_HOLDS_SECRET)
        val main = source.read() ?: refuse(WorkRefusal.SOURCE_NOT_READ)
        val view = WorkView(number, WorkPhase.STARTING)
        val sent = WorkRecord(sandbox.suborg, sandbox.id, main.commit, view, requestKey = requestKey)
        records.keep(sent)
        return when (relay.start(sandbox.id, number, text, main.tarGz)) {
            WorkState.Busy -> drop(sent, WorkRefusal.SANDBOX_BUSY)
            WorkState.SourceTooLarge -> drop(sent, WorkRefusal.SOURCE_TOO_LARGE)
            WorkState.AskAgain, WorkState.Unknown -> refuse(WorkRefusal.SANDBOX_NOT_ANSWERING)
            WorkState.NotStarted -> show(sent, WorkPhase.NOT_STARTED)
            else -> working(sent)
        }
    }

    private fun drop(
        record: WorkRecord,
        refusal: WorkRefusal,
    ): Nothing {
        records.forget(record)
        refuse(refusal)
    }

    private fun wasCutOff(record: WorkRecord): Boolean =
        record.view.state == WorkPhase.STARTING && records.isFromBeforeTheStart(record)

    private fun interrupt(
        record: WorkRecord,
        why: WorkInterruption,
    ): WorkView {
        val view = WorkView(record.view.ticket, WorkPhase.INTERRUPTED, refusal = why.name)
        records.keep(record.copy(view = view))
        notice.tell(record.suborg, record.sandboxId, why.notice(record.view.ticket))
        return view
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
        val phase = record.view.state
        if (sandboxes.isGone(id)) {
            if (phase != WorkPhase.NOT_STARTED) interrupt(record, WorkInterruption.SANDBOX_ENDED)
            return
        }
        val number = record.view.ticket
        val state = relay.state(id, number)
        val started = state is WorkState.Working || state is WorkState.Waiting || state is WorkState.Ended
        val running = phase == WorkPhase.WORKING || phase == WorkPhase.WAITING_FOR_OWNER
        if (started && !running) sandboxes.countAsWork(id)
        when (state) {
            WorkState.Working -> show(record, WorkPhase.WORKING)
            is WorkState.Waiting -> {
                show(record, WorkPhase.WAITING_FOR_OWNER)
                notice.tell(record.suborg, id, NoticeKind.WaitsForOwner(number, state.wait))
            }
            is WorkState.Ended -> settle(record, state.changes)
            WorkState.TooLarge -> refused(record, ResultRefusal.RESULT_TOO_LARGE.name)
            WorkState.Unreadable -> refused(record, RESULT_UNREADABLE)
            WorkState.NotStarted ->
                if (running) {
                    interrupt(record, WorkInterruption.RELAY_HOLDS_NO_WORK)
                } else {
                    show(record, WorkPhase.NOT_STARTED)
                }
            WorkState.Unknown ->
                if (running || wasCutOff(record)) interrupt(record, WorkInterruption.RELAY_HOLDS_NO_WORK)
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
        notice.tell(record.suborg, record.sandboxId, NoticeKind.ResultHoldsSecret(record.view.ticket))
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
    ): T = lockOf(sandboxId).withLock(block)

    private fun lockOf(sandboxId: String) = locks.computeIfAbsent(sandboxId) { ReentrantLock() }
}
