package dev.kore.bff.agentstate

import java.time.Duration
import java.time.Instant

enum class AgentState(val wire: String) {
    WORKING("working"),
    WAITING("waiting"),
    BLOCKED("blocked"),
    SILENT("silent"),
    DONE("done"),
    FAILED("failed"),
}

object AgentStateRule {
    fun of(
        events: List<AgentEvent>,
        promisedWithin: Duration,
        now: Instant,
    ): AgentState {
        val telemetry =
            events
                .filter { it.source == EventSource.TELEMETRY }
                .distinctBy { it.sequence }
                .sortedBy { it.sequence }
        val outcome = latestOf(telemetry, EventKind.SUCCEEDED, EventKind.FAILED)?.kind
        val blockState = latestOf(telemetry, EventKind.BLOCKED, EventKind.UNBLOCKED)?.kind
        return when {
            outcome == EventKind.FAILED -> AgentState.FAILED
            outcome == EventKind.SUCCEEDED -> AgentState.DONE
            isSilent(telemetry, promisedWithin, now) -> AgentState.SILENT
            blockState == EventKind.BLOCKED -> AgentState.BLOCKED
            openRequests(telemetry) > 0 -> AgentState.WAITING
            else -> AgentState.WORKING
        }
    }

    private fun latestOf(
        telemetry: List<AgentEvent>,
        vararg kinds: EventKind,
    ): AgentEvent? = telemetry.lastOrNull { it.kind in kinds }

    private fun isSilent(
        telemetry: List<AgentEvent>,
        promisedWithin: Duration,
        now: Instant,
    ): Boolean {
        val lastActivity = telemetry.maxOfOrNull { it.at } ?: return true
        return lastActivity.isAfter(now) || Duration.between(lastActivity, now) > promisedWithin
    }

    private fun openRequests(telemetry: List<AgentEvent>): Int {
        val opened = telemetry.count { it.kind == EventKind.REQUEST_OPENED }
        val answered = telemetry.count { it.kind == EventKind.REQUEST_ANSWERED }
        return opened - answered
    }
}
