package dev.kore.agentruntime.sandbox

import java.time.Instant

data class SuborgNotice(val suborg: String, val notice: Notice, val over: Boolean = false)

data class EndedSandbox(
    val id: String,
    val suborg: String,
    val holder: String?,
    val lane: String,
    val endedAt: Instant,
    val signedOut: Boolean,
)

enum class LastEnd(val kind: (signedOut: Boolean) -> NoticeKind) {
    NO_ARCHIVE({ NoticeKind.DeletedWithNoArchive }),
    EARLY_ARCHIVE({ NoticeKind.DeletedWithEarlyArchive }),
    NO_ADAPTER({ NoticeKind.DeletedUnarchived(resultsRead = true, signedOut = it) }),
    NO_ADAPTER_UNREAD({ NoticeKind.DeletedUnarchived(resultsRead = false, signedOut = it) }),
}

data class PendingEnd(val ended: EndedSandbox, val requestKey: String?, val lastEnd: LastEnd?)

data class OpenRevoke(val suborg: String, val workerIdentityId: String, val endsAt: Instant)

data class History(
    val notices: List<SuborgNotice> = emptyList(),
    val ended: List<EndedSandbox> = emptyList(),
    val pending: Map<String, PendingEnd> = emptyMap(),
    val endedKeys: Set<String> = emptySet(),
    val sawSignIn: Set<String> = emptySet(),
    val openRevokes: Map<String, OpenRevoke> = emptyMap(),
)

interface HistoryStore {
    fun load(): History

    fun save(history: History)

    fun damaged(): String? = null
}

class MemoryHistory : HistoryStore {
    private var history = History()

    override fun load(): History = history

    override fun save(history: History) {
        this.history = history
    }
}
