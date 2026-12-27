package dev.kore.bff.agentstate

import java.time.Instant

enum class EventSource {
    TELEMETRY,
    AGENT,
}

enum class EventKind {
    ACTIVITY,
    BLOCKED,
    UNBLOCKED,
    REQUEST_OPENED,
    REQUEST_ANSWERED,
    SUCCEEDED,
    FAILED,
}

data class AgentEvent(
    val sequence: Long,
    val at: Instant,
    val source: EventSource,
    val kind: EventKind,
)
