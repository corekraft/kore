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

data class History(
    val notices: List<SuborgNotice> = emptyList(),
    val ended: List<EndedSandbox> = emptyList(),
    val earlyArchives: Map<String, ArchiveResult.Confirmed> = emptyMap(),
)

interface HistoryStore {
    fun load(): History

    fun save(history: History)
}

class MemoryHistory : HistoryStore {
    private var history = History()

    override fun load(): History = history

    override fun save(history: History) {
        this.history = history
    }
}
