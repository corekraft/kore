package dev.kore.agentruntime.sandbox

import java.time.Instant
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
            "The service could not sign out the agent sandbox $sandboxId. End its session in the account settings now."
    }

    data object SuspendedAndDeleted : NoticeKind {
        override fun message(sandboxId: String) =
            "The agent sandbox $sandboxId was suspended, so a copy of its memory can exist. The service " +
                "deletes it with no archive. End its session in the account settings."
    }

    data object CrashedAndDeleted : NoticeKind {
        override fun message(sandboxId: String) =
            "The agent sandbox $sandboxId crashed and its files are gone. The service deletes it with no " +
                "archive. End its session in the account settings."
    }

    data object DeletedWithNoArchive : NoticeKind {
        override fun message(sandboxId: String) = "The agent sandbox $sandboxId is deleted at its last end with " +
            "no archive. End its session in the account settings."
    }

    data object DeletedWithEarlyArchive : NoticeKind {
        override fun message(sandboxId: String) = "The agent sandbox $sandboxId is deleted at its last end. " +
            "Only its archive from before that end is confirmed. End its session in the account settings."
    }

    data object SignInUnchecked : NoticeKind {
        override fun message(sandboxId: String) =
            "The service could not check for a sign-in in the agent sandbox $sandboxId, and it could not sign " +
                "out. If you signed in there, end its session in the account settings."
    }

    data class Deleted(val cause: EndCause) : NoticeKind {
        override fun message(sandboxId: String) = "The agent sandbox $sandboxId is deleted, because " +
            "${cause.told}. End its session in the account settings."
    }

    data class DeletedUnarchived(
        val resultsRead: Boolean,
        val signedOut: Boolean,
        val cause: EndCause,
        val unchecked: Boolean = false,
    ) : NoticeKind {
        override fun message(sandboxId: String) = listOfNotNull(
            "The agent sandbox $sandboxId is deleted, because ${cause.told}.",
            "No archive of it exists, because no archive adapter is set.",
            "The last results were not read.".takeUnless { resultsRead },
            when {
                signedOut -> "End its session in the account settings."
                unchecked -> "The service could not check for a sign-in there. If you signed in, end its session " +
                    "in the account settings."
                else -> "Its sign-out failed. End its session in the account settings now."
            },
        ).joinToString(" ")
    }

    data class IdentityNotRevoked(val endsAt: Instant) : NoticeKind {
        override fun message(sandboxId: String) =
            "The worker identity of the agent sandbox $sandboxId is not revoked. It ends at $endsAt."
    }

    data object IdentityRevoked : NoticeKind {
        override fun message(sandboxId: String) = "The worker identity of the agent sandbox $sandboxId is revoked."
    }

    data class IdentityEnded(val endsAt: Instant) : NoticeKind {
        override fun message(sandboxId: String) =
            "The worker identity of the agent sandbox $sandboxId has ended at $endsAt and was not revoked."
    }

    data object UnreadableRecord : NoticeKind {
        override fun message(sandboxId: String) =
            "The service could not read the record of the agent sandbox $sandboxId, so it did not end it. " +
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

private val TOLD_AT_ONCE = setOf(EndReason.CRASHED, EndReason.SUSPENDED)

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
    fun signOutResult(id: String, signedOut: Boolean, unchecked: Boolean, failed: Boolean) {
        val end = history.pending[id] ?: return
        ending(end.copy(ended = end.ended.copy(signedOut = signedOut), unchecked = unchecked, signOutFailed = failed))
    }

    @Synchronized
    fun provenSignOut(id: String, proven: Boolean) {
        val changed = if (proven) history.signedOut + id else history.signedOut - id
        if (changed != history.signedOut) keep(history.copy(signedOut = changed))
    }

    @Synchronized
    fun wasSignedOut(id: String): Boolean = id in history.signedOut

    @Synchronized
    fun finishEnd(id: String) {
        val end = history.pending[id] ?: return
        val suborg = end.ended.suborg
        val told = end.lastEnd?.kind(!end.signOutFailed, end.unchecked, end.cause)
            ?: NoticeKind.Deleted(end.cause).takeIf { end.ended.endedBecause !in TOLD_AT_ONCE }
        told?.let { tell(suborg, id, it) }
        keep(
            history.copy(
                ended = history.ended + end.ended,
                pending = history.pending - id,
                endedKeys = history.endedKeys + listOfNotNull(end.requestKey?.let { "$suborg/$it" }),
            ),
        )
    }

    @Synchronized
    fun keepRevoke(id: String, open: OpenRevoke) {
        keep(history.copy(openRevokes = mapOf(id to open) + history.openRevokes))
        tell(open.suborg, id, NoticeKind.IdentityNotRevoked(open.endsAt))
    }

    @Synchronized
    fun revokeFailed(id: String): OpenRevoke? {
        val open = history.openRevokes[id] ?: return null
        val tried = open.copy(tries = open.tries + 1)
        keep(history.copy(openRevokes = history.openRevokes + (id to tried)))
        return tried
    }

    @Synchronized
    fun openRevokes(): Map<String, OpenRevoke> = history.openRevokes

    @Synchronized
    fun closeRevoke(id: String, outcome: NoticeKind) {
        val open = history.openRevokes[id] ?: return
        tell(open.suborg, id, outcome)
        keep(history.copy(openRevokes = history.openRevokes - id))
    }

    @Synchronized
    fun pendingEnds(): Set<String> = history.pending.keys.toSet()

    @Synchronized
    fun endedAtOnce(id: String): Boolean = history.pending[id]?.ended?.endedBecause != null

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

    private fun keep(changed: History) {
        history = changed
        store.save(changed)
    }
}
