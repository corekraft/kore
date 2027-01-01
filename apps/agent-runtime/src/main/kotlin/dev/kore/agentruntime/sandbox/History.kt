package dev.kore.agentruntime.sandbox

import com.fasterxml.jackson.annotation.JsonInclude
import java.time.Instant

data class SuborgNotice(val suborg: String, val notice: Notice, val over: Boolean = false)

enum class EndReason { CRASHED, SUSPENDED, LOST }

enum class EndCause(val told: String) {
    STOPPED("it was stopped"),
    IDLE("there was no work in it before its idle end"),
    NO_SIGN_IN("no sign-in was made in it in time"),
    LAST_END("it reached its last end"),
    CRASHED("it crashed"),
    SUSPENDED("it was suspended"),
    LOST("it was not found"),
}

data class EndedSandbox(
    val id: String,
    val suborg: String,
    val holder: String?,
    val lane: String,
    val endedAt: Instant,
    val signedOut: Boolean,
    val endedBecause: EndReason? = null,
)

data class TranscriptEnd(
    val suborg: String,
    val endedAt: Instant,
    val marked: Boolean? = null,
)

enum class LastEnd(val kind: (signedOut: Boolean, unchecked: Boolean, cause: EndCause) -> NoticeKind) {
    NO_ARCHIVE({ _, _, _ -> NoticeKind.DeletedWithNoArchive }),
    EARLY_ARCHIVE({ _, _, _ -> NoticeKind.DeletedWithEarlyArchive }),
    NO_ADAPTER({ signedOut, unchecked, cause -> NoticeKind.DeletedUnarchived(true, signedOut, cause, unchecked) }),
    NO_ADAPTER_UNREAD({ signedOut, unchecked, cause ->
        NoticeKind.DeletedUnarchived(false, signedOut, cause, unchecked)
    }),
}

data class PendingEnd(
    val ended: EndedSandbox,
    val requestKey: String?,
    val lastEnd: LastEnd?,
    val unchecked: Boolean = false,
    val signOutFailed: Boolean = false,
    val cause: EndCause = EndCause.STOPPED,
    @JsonInclude(JsonInclude.Include.NON_NULL)
    val marked: Boolean? = null,
)

data class OpenRevoke(
    val suborg: String,
    val workerIdentityId: String,
    val endsAt: Instant,
    val since: Instant,
    val tries: Int = 1,
)

data class History(
    val notices: List<SuborgNotice> = emptyList(),
    val ended: List<EndedSandbox> = emptyList(),
    val pending: Map<String, PendingEnd> = emptyMap(),
    val endedKeys: Set<String> = emptySet(),
    val signedOut: Set<String> = emptySet(),
    val sawSignIn: Set<String> = emptySet(),
    val openRevokes: Map<String, OpenRevoke> = emptyMap(),
    @JsonInclude(JsonInclude.Include.NON_EMPTY)
    val transcriptEnds: Map<String, TranscriptEnd> = emptyMap(),
    @JsonInclude(JsonInclude.Include.NON_EMPTY)
    val pendingTranscriptEnds: Map<String, TranscriptEnd> = emptyMap(),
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
