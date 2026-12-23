package dev.kore.agentruntime.sandbox

import java.time.Instant

data class SuborgNotice(val suborg: String, val notice: Notice)

data class EndedSandbox(
    val id: String,
    val suborg: String,
    val holder: String?,
    val lane: String,
    val endedAt: Instant,
    val signedOut: Boolean,
)

data class PendingEnd(val ended: EndedSandbox, val requestKey: String?, val notice: String?)

data class History(
    val notices: List<SuborgNotice> = emptyList(),
    val ended: List<EndedSandbox> = emptyList(),
    val earlyArchives: Map<String, ArchiveResult.Confirmed> = emptyMap(),
    val pending: Map<String, PendingEnd> = emptyMap(),
    val endedKeys: Set<String> = emptySet(),
    val sawSignIn: Set<String> = emptySet(),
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
