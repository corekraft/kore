package dev.kore.agentruntime.sandbox

import java.util.UUID
import org.slf4j.LoggerFactory

sealed interface NoticeKind {
    fun message(sandboxId: String): String

    data object SignedOut : NoticeKind {
        override fun message(sandboxId: String) =
            "The agent sandbox $sandboxId ends and is signed out. End its session in the account settings."
    }

    data object SignOutFailed : NoticeKind {
        override fun message(sandboxId: String) =
            "The sign-out of the agent sandbox $sandboxId failed. End its session in the account settings now."
    }

    data object DeletedWithNoArchive : NoticeKind {
        override fun message(sandboxId: String) =
            "The agent sandbox $sandboxId is deleted at its last end with no archive."
    }

    data object DeletedWithEarlyArchive : NoticeKind {
        override fun message(sandboxId: String) = "The agent sandbox $sandboxId is deleted at its last end. " +
            "Only its archive from before that end is confirmed."
    }

    data object UnreadableRecord : NoticeKind {
        override fun message(sandboxId: String) =
            "The service cannot read the record of the agent sandbox $sandboxId, so it does not end it. " +
                "End its session in the account settings. Then restore $sandboxId.json in the directory of " +
                "agent-runtime.substrate.records; the service log names the cause. Only if the file does not " +
                "parse, delete it and its actor with kubectl-ate."
    }

    data class WaitsForOwner(val ticket: Int, val wait: Int) : NoticeKind {
        override fun message(sandboxId: String) =
            "The agent sandbox $sandboxId waits for the owner on ticket $ticket, wait $wait. Open its terminal."
    }

    data class ResultHoldsSecret(val ticket: Int) : NoticeKind {
        override fun message(sandboxId: String) =
            "The result of ticket $ticket from the agent sandbox $sandboxId holds a secret. Nothing was pushed. " +
                "End the sandbox, and end its session in the account settings."
    }

    data class TicketEndedWithSandbox(val ticket: Int) : NoticeKind {
        override fun message(sandboxId: String) = interrupted(ticket, sandboxId) +
            "The sandbox ended before the service took its result, so unsent work is lost. It is not started again."
    }

    data class TicketLostBySandbox(val ticket: Int) : NoticeKind {
        override fun message(sandboxId: String) = interrupted(ticket, sandboxId) +
            "The sandbox holds no work of it any more. It is not started again."
    }
}

private fun interrupted(ticket: Int, sandboxId: String) =
    "The work of ticket $ticket in the agent sandbox $sandboxId is interrupted. "

fun interface OwnerNotice {
    fun tell(suborg: String, sandboxId: String, kind: NoticeKind)
}

data class Notice(val id: String, val sandboxId: String, val message: String)

class ServiceHistory(private val store: HistoryStore = MemoryHistory()) : OwnerNotice {
    private val log = LoggerFactory.getLogger(ServiceHistory::class.java)
    private var history = store.load()

    @Synchronized
    override fun tell(suborg: String, sandboxId: String, kind: NoticeKind) {
        val message = kind.message(sandboxId)
        if (history.notices.any { !it.over && it.suborg == suborg && it.notice.message == message }) return
        val told = SuborgNotice(suborg, Notice(UUID.randomUUID().toString(), sandboxId, message))
        keep(history.copy(notices = history.notices + told))
        log.warn("Notice to the owner: {}", message)
    }

    @Synchronized
    fun overUnless(kind: NoticeKind, sandboxIds: Collection<String>) {
        val notices = history.notices.map {
            val id = it.notice.sandboxId
            if (id in sandboxIds || it.notice.message != kind.message(id)) it else it.copy(over = true)
        }
        if (notices != history.notices) keep(history.copy(notices = notices))
    }

    @Synchronized
    fun notices(suborg: String): List<Notice> = history.notices.filter { it.suborg == suborg }.map { it.notice }

    @Synchronized
    fun ending(end: PendingEnd) = keep(history.copy(pending = history.pending + (end.ended.id to end)))

    @Synchronized
    fun finishEnd(id: String) {
        val end = history.pending[id] ?: return
        val suborg = end.ended.suborg
        end.lastEnd?.let { tell(suborg, id, it.kind) }
        keep(
            history.copy(
                ended = history.ended + end.ended,
                pending = history.pending - id,
                endedKeys = history.endedKeys + listOfNotNull(end.requestKey?.let { "$suborg/$it" }),
            ),
        )
    }

    @Synchronized
    fun pendingEnds(): Set<String> = history.pending.keys.toSet()

    @Synchronized
    fun hasEnded(suborg: String, requestKey: String): Boolean = "$suborg/$requestKey" in history.endedKeys ||
        history.pending.values.any { it.ended.suborg == suborg && it.requestKey == requestKey }

    fun damaged(): String? = store.damaged()

    @Synchronized
    fun sawSignIn(id: String) {
        if (id !in history.sawSignIn) keep(history.copy(sawSignIn = history.sawSignIn + id))
    }

    @Synchronized
    fun hadSignIn(id: String): Boolean = id in history.sawSignIn

    @Synchronized
    fun endedOf(suborg: String): List<EndedSandbox> = history.ended.filter { it.suborg == suborg }

    @Synchronized
    fun archived(id: String, archive: ArchiveResult.Confirmed) =
        keep(history.copy(earlyArchives = history.earlyArchives + (id to archive)))

    @Synchronized
    fun archiveOf(id: String): ArchiveResult.Confirmed? = history.earlyArchives[id]

    private fun keep(changed: History) {
        history = changed
        store.save(changed)
    }
}
