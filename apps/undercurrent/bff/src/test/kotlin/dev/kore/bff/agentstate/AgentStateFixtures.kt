package dev.kore.bff.agentstate

import java.time.Duration
import java.time.Instant

internal val NOW: Instant = Instant.parse("2026-12-23T07:00:00Z")

internal val PROMISED: Duration = Duration.ofMinutes(30)

internal fun telemetry(
    sequence: Long,
    minutesAgo: Long,
    kind: EventKind,
): AgentEvent {
    val at = NOW.minusSeconds(minutesAgo * SECONDS_PER_MINUTE)
    return AgentEvent(sequence, at, EventSource.TELEMETRY, kind)
}

internal fun agentClaim(
    sequence: Long,
    kind: EventKind,
): AgentEvent = AgentEvent(sequence, NOW, EventSource.AGENT, kind)

internal fun stateOf(vararg events: AgentEvent): AgentState =
    AgentStateRule.of(events.toList(), PROMISED, NOW)

internal data class AgentStateFixture(
    val name: String,
    val expected: AgentState,
    val events: List<AgentEvent>,
)

internal val AGENT_STATE_FIXTURES: List<AgentStateFixture> =
    listOf(
        AgentStateFixture(
            name = "an agent that reports activity within its promised time",
            expected = AgentState.WORKING,
            events = listOf(telemetry(1, 5, EventKind.ACTIVITY)),
        ),
        AgentStateFixture(
            name = "an agent that waits on a recorded request to another agent",
            expected = AgentState.WAITING,
            events =
                listOf(
                    telemetry(1, 5, EventKind.ACTIVITY),
                    telemetry(2, 6, EventKind.REQUEST_OPENED),
                ),
        ),
        AgentStateFixture(
            name = "an agent that raises a blocker and has not cleared it",
            expected = AgentState.BLOCKED,
            events =
                listOf(
                    telemetry(1, 5, EventKind.ACTIVITY),
                    telemetry(2, 6, EventKind.BLOCKED),
                ),
        ),
        AgentStateFixture(
            name = "a registered agent with no activity past its promised time",
            expected = AgentState.SILENT,
            events = listOf(telemetry(1, 120, EventKind.ACTIVITY)),
        ),
        AgentStateFixture(
            name = "an agent whose run succeeded",
            expected = AgentState.DONE,
            events =
                listOf(
                    telemetry(1, 5, EventKind.ACTIVITY),
                    telemetry(2, 4, EventKind.SUCCEEDED),
                ),
        ),
        AgentStateFixture(
            name = "an agent whose run failed",
            expected = AgentState.FAILED,
            events =
                listOf(
                    telemetry(1, 5, EventKind.ACTIVITY),
                    telemetry(2, 4, EventKind.FAILED),
                ),
        ),
    )

private const val SECONDS_PER_MINUTE = 60L
