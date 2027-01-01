package dev.kore.agentruntime.transcript

import dev.kore.agentruntime.sandbox.ServiceHistory

class HistoryTranscriptEnds(private val history: ServiceHistory) : SandboxEnds {
    override fun endWithMarkOrUnconfirmed(sandbox: String): SandboxEnd {
        val end = history.transcriptEnd(sandbox) ?: return SandboxEnd.Unconfirmed
        val marked = end.marked ?: return SandboxEnd.Unconfirmed
        return SandboxEnd.Ended(end.suborg, end.endedAt, marked)
    }
}
